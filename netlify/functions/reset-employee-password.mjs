import { randomBytes } from "node:crypto";
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  updateSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const AUTHORIZED_DEPARTMENTS = new Set([
  "Executive_Office",
  "Human_Resources",
]);

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function isActive(value) {
  return ["true", "yes", "1", "active"].includes(
    String(value ?? "").trim().toLowerCase()
  );
}

function getColumn(row, headerRow, name) {
  const index = headerRow.indexOf(name);

  return index === -1
    ? ""
    : String(row[index] ?? "").trim();
}

function generateTemporaryPassword() {
  return `Rp!${randomBytes(24).toString("base64url")}`;
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers,
      body: "",
    };
  }

  if (event.httpMethod !== "POST") {
    return response(405, {
      error: "Method not allowed.",
    });
  }

  let rollbackContext = null;

  try {
    const authorization =
      event.headers?.authorization ||
      event.headers?.Authorization ||
      "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return response(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);

    const [employeeRows, departmentRows, roleRows] = await Promise.all([
      getSheetRows("'Employees'!A1:Z"),
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
    ]);

    if (!employeeRows.length || !departmentRows.length || !roleRows.length) {
      return response(500, {
        error: "Required employee, department, or role worksheets could not be loaded.",
      });
    }

    const employeeHeaders = employeeRows[0];
    const departmentHeaders = departmentRows[0];
    const roleHeaders = roleRows[0];

    const requiredColumns = [
      "FirebaseUID",
      "EmployeeID",
      "AccountStatus",
      "DepartmentID",
      "RoleID",
      "MustChangePassword",
      "UpdatedAt",
    ];

    if (
      !requiredColumns.every((column) =>
        employeeHeaders.includes(column)
      )
    ) {
      return response(500, {
        error: "The Employees worksheet is missing required columns.",
      });
    }

    // Always authorize from the current Employees and Roles worksheets.
    // Do not trust a potentially stale Administrator custom claim.
    const requestingEmployees = employeeRows.slice(1).filter(
      (row) =>
        getColumn(row, employeeHeaders, "FirebaseUID") ===
        decodedToken.uid
    );

    if (requestingEmployees.length !== 1) {
      return response(403, {
        error: "Your account could not be uniquely matched to an employee record.",
      });
    }

    const requestingEmployee = requestingEmployees[0];

    if (
      !isActive(
        getColumn(requestingEmployee, employeeHeaders, "AccountStatus")
      )
    ) {
      return response(403, {
        error: "Your employee account is not active.",
      });
    }

    const requestingRoleId = getColumn(
      requestingEmployee,
      employeeHeaders,
      "RoleID"
    );
    const requestingDepartmentId = getColumn(
      requestingEmployee,
      employeeHeaders,
      "DepartmentID"
    );
    const requestingRoleMatches = roleRows.slice(1).filter(
      (row) => getColumn(row, roleHeaders, "RoleID") === requestingRoleId
    );
    const requestingDepartmentMatches = departmentRows.slice(1).filter(
      (row) =>
        getColumn(row, departmentHeaders, "DepartmentID") ===
        requestingDepartmentId
    );

    if (
      requestingRoleMatches.length !== 1 ||
      requestingDepartmentMatches.length !== 1
    ) {
      return response(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const isAdministrator =
      getColumn(requestingRoleMatches[0], roleHeaders, "RoleName").toLowerCase() ===
      "administrator";
    const requestingDepartmentName = getColumn(requestingDepartmentMatches[0], departmentHeaders, "DepartmentName").toLowerCase();
    const isExecutiveOffice =
      requestingDepartmentId === "Executive_Office" ||
      requestingDepartmentName === "executive office";
    const isHumanResources =
      requestingDepartmentId === "Human_Resources" ||
      requestingDepartmentName === "human resources";

    const hasAccess =
      isAdministrator ||
      AUTHORIZED_DEPARTMENTS.has(
        getColumn(requestingEmployee, employeeHeaders, "DepartmentID")
      );

    if (!hasAccess) {
      return response(403, {
        error: "Executive Office or Human Resources access required.",
      });
    }

    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        error: "Invalid request body.",
      });
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return response(400, {
        error: "Password reset data must be a valid object.",
      });
    }

    const employeeId = String(body.employeeId || "").trim();

    if (!employeeId) {
      return response(400, {
        error: "An employee ID is required.",
      });
    }

    // Locate exactly one employee record. Never reset an account when
    // worksheet data contains duplicate employee IDs.
    const matchingEmployeeIndexes = [];

    employeeRows.forEach((row, index) => {
      if (
        index > 0 &&
        getColumn(row, employeeHeaders, "EmployeeID") === employeeId
      ) {
        matchingEmployeeIndexes.push(index);
      }
    });

    if (matchingEmployeeIndexes.length === 0) {
      return response(404, {
        error: "Employee account could not be found.",
      });
    }

    if (matchingEmployeeIndexes.length !== 1) {
      return response(409, {
        error: "Duplicate employee IDs were found. No password changes were made.",
      });
    }

    const employeeIndex = matchingEmployeeIndexes[0];
    const employeeRow = [...employeeRows[employeeIndex]];

    const targetDepartmentId = getColumn(employeeRow, employeeHeaders, "DepartmentID");
    if (
      !isAdministrator &&
      isHumanResources &&
      targetDepartmentId !== requestingDepartmentId
    ) {
      return response(403, {
        error: "Human Resources may reset passwords only for employees assigned to Human Resources.",
      });
    }

    const targetUid = getColumn(
      employeeRow,
      employeeHeaders,
      "FirebaseUID"
    );

    const targetRoleId = getColumn(
      employeeRow,
      employeeHeaders,
      "RoleID"
    );

    if (!targetUid) {
      return response(400, {
        error: "The employee does not have a linked Firebase account.",
      });
    }

    const linkedEmployeeRecords = employeeRows.slice(1).filter(
      (row) =>
        getColumn(row, employeeHeaders, "FirebaseUID") === targetUid
    );

    if (linkedEmployeeRecords.length !== 1) {
      return response(409, {
        error: "This Firebase account is linked to multiple employee records. No password changes were made.",
      });
    }

    // Resolve the employee's current system role without accepting duplicates.
    const targetRoleMatches = roleRows.slice(1).filter(
      (row) =>
        getColumn(row, roleHeaders, "RoleID") === targetRoleId
    );

    if (targetRoleMatches.length !== 1) {
      return response(409, {
        error: "The target employee's system role could not be uniquely verified. No password changes were made.",
      });
    }

    const targetRoleName = getColumn(
      targetRoleMatches[0],
      roleHeaders,
      "RoleName"
    );

    // Only an existing Administrator may reset an Administrator account.
    if (
      targetRoleName.toLowerCase() === "administrator" &&
      !isAdministrator &&
      !isExecutiveOffice
    ) {
      return response(403, {
        error: "Only an existing Administrator can reset an Administrator account.",
      });
    }

    const targetUser = await adminAuth.getUser(targetUid);
    const originalClaims = targetUser.customClaims || {};
    const originalEmployeeRow = [...employeeRow];
    const temporaryPassword = generateTemporaryPassword();
    const mustChangePasswordAt = Date.now();
    const sheetRowNumber = employeeIndex + 1;

    // Save rollback information before changing either system. The temporary
    // password is applied last so a failed Sheets write cannot silently
    // replace the employee's password without returning the new credential.
    rollbackContext = {
      targetUid,
      originalClaims,
      originalEmployeeRow,
      sheetRowNumber,
      headerCount: employeeHeaders.length,
      claimsUpdated: false,
      sheetUpdated: false,
      passwordUpdateAttempted: false,
    };

    rollbackContext.claimsUpdated = true;

    await adminAuth.setCustomUserClaims(targetUid, {
      ...originalClaims,
      mustChangePassword: true,
      mustChangePasswordAt,
    });

    while (employeeRow.length < employeeHeaders.length) {
      employeeRow.push("");
    }

    employeeRow[
      employeeHeaders.indexOf("MustChangePassword")
    ] = "TRUE";

    employeeRow[
      employeeHeaders.indexOf("UpdatedAt")
    ] = new Date().toISOString();

    rollbackContext.sheetUpdated = true;

    await updateSheetRow(
      `'Employees'!A${sheetRowNumber}:N${sheetRowNumber}`,
      [employeeRow.slice(0, employeeHeaders.length)]
    );

    // Apply the temporary password only after the account marker and
    // employee worksheet have both been saved successfully.
    // Once this call begins, Firebase may apply the password even if
    // the client receives a timeout. Preserve the mandatory-change marker
    // so an administrator can safely issue another reset if needed.
    rollbackContext.passwordUpdateAttempted = true;

    await adminAuth.updateUser(targetUid, {
      password: temporaryPassword,
    });

    rollbackContext = null;

    return response(200, {
      success: true,
      message: "Employee password reset successfully.",
      employee: {
        employeeId,
        username: getColumn(
          employeeRow,
          employeeHeaders,
          "Username"
        ),
      },
      temporaryPassword,
      mustChangePassword: true,
    });
  } catch (error) {
    if (rollbackContext?.passwordUpdateAttempted) {
      console.error(
        "Password reset outcome is ambiguous; preserving the mandatory-change state so the account can be reset again."
      );
    } else if (rollbackContext) {
      // Roll back each store independently so one failed compensation
      // does not prevent the other store from being restored.
      if (rollbackContext.sheetUpdated) {
        try {
          const lastColumn = "N";
          await updateSheetRow(
            `'Employees'!A${rollbackContext.sheetRowNumber}:${lastColumn}${rollbackContext.sheetRowNumber}`,
            [rollbackContext.originalEmployeeRow.slice(0, rollbackContext.headerCount)]
          );
        } catch (rollbackSheetError) {
          console.error(
            "Password reset worksheet rollback failed:",
            rollbackSheetError.message
          );
        }
      }

      if (rollbackContext.claimsUpdated) {
        try {
          await adminAuth.setCustomUserClaims(
            rollbackContext.targetUid,
            rollbackContext.originalClaims
          );
        } catch (rollbackClaimsError) {
          console.error(
            "Password reset claims rollback failed:",
            rollbackClaimsError.message
          );
        }
      }
    }

    console.error("Employee password reset failed:", error.message);

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return response(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    if (error.code === "auth/user-not-found") {
      return response(404, {
        error: "The Firebase account could not be found.",
      });
    }

    return response(500, {
      error: "Unable to reset employee password.",
    });
  }
};
