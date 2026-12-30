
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

const REQUIRED_EMPLOYEE_COLUMNS = [
  "EmployeeID",
  "FirebaseUID",
  "Username",
  "FirstName",
  "LastName",
  "Email",
  "DepartmentID",
  "Position",
  "RoleID",
  "AccountStatus",
  "MustChangePassword",
  "UpdatedAt",
];

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function getColumn(row, headerRow, name) {
  const index = headerRow.indexOf(name);
  return index === -1 ? "" : String(row[index] ?? "").trim();
}

function isActive(value) {
  return ["active", "true", "yes", "1"].includes(
    String(value ?? "").trim().toLowerCase()
  );
}

function rowsToObjects(rows) {
  if (!rows || rows.length < 2) return [];

  return rows.slice(1).map((row) => {
    const record = {};

    rows[0].forEach((column, index) => {
      record[column] = row[index] ?? "";
    });

    return record;
  });
}

function normalizeUsername(value) {
  return String(value ?? "").trim().toLowerCase();
}

function validUsername(value) {
  return /^[a-zA-Z0-9._-]{3,40}$/.test(value);
}

function validPassword(value) {
  return (
    typeof value === "string" &&
    value.length >= 12 &&
    value.length <= 128 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /[0-9]/.test(value)
  );
}

function internalEmail(username) {
  return `${normalizeUsername(username)}@login.royalpixel.invalid`;
}

function columnLetter(number) {
  let result = "";
  let value = number;

  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }

  return result;
}

async function restoreFirebaseUser(uid, originalUser, originalClaims) {
  await adminAuth.updateUser(uid, {
    email: originalUser.email,
    displayName: originalUser.displayName || null,
    disabled: originalUser.disabled,
  });

  await adminAuth.setCustomUserClaims(uid, originalClaims);
}

async function restoreSheetRow(sheetRowNumber, originalRow, headerCount) {
  const lastColumn = columnLetter(headerCount);

  await updateSheetRow(
    `'Employees'!A${sheetRowNumber}:${lastColumn}${sheetRowNumber}`,
    [originalRow.slice(0, headerCount)]
  );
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

    const [employeeRows, departmentRows, roleRows] =
      await Promise.all([
        getSheetRows("'Employees'!A1:Z"),
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
      ]);

    if (
      !employeeRows.length ||
      !departmentRows.length ||
      !roleRows.length
    ) {
      return response(500, {
        error: "Required worksheet headers could not be loaded.",
      });
    }

    const employeeHeaders = employeeRows[0];

    if (!employeeHeaders.includes("Title")) {
      employeeHeaders.push("Title");
      await updateSheetRow("'Employees'!A1:Z1", [employeeHeaders]);
    }

    if (
      !REQUIRED_EMPLOYEE_COLUMNS.every((column) =>
        employeeHeaders.includes(column)
      )
    ) {
      return response(500, {
        error: "The Employees worksheet is missing required columns.",
      });
    }

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    // Verify the requesting account against the current employee records.
    const requestingEmployees = employees.filter(
      (employee) =>
        String(employee.FirebaseUID ?? "").trim() === decodedToken.uid
    );

    if (requestingEmployees.length !== 1) {
      return response(403, {
        error: "Your account does not have a valid employee record.",
      });
    }

    const requester = requestingEmployees[0];

    if (!isActive(requester.AccountStatus)) {
      return response(403, {
        error: "Your employee account is inactive.",
      });
    }

    const requesterRoleMatches = roles.filter(
      (item) =>
        String(item.RoleID ?? "").trim() ===
        String(requester.RoleID ?? "").trim()
    );
    const requesterDepartmentMatches = departments.filter(
      (item) =>
        String(item.DepartmentID ?? "").trim() ===
        String(requester.DepartmentID ?? "").trim()
    );

    if (
      requesterRoleMatches.length !== 1 ||
      requesterDepartmentMatches.length !== 1
    ) {
      return response(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const requesterDepartmentId = String(requester.DepartmentID ?? "").trim();
    const requesterDepartmentName = String(requesterDepartmentMatches[0].DepartmentName ?? "").trim().toLowerCase();
    const requesterRoleName = String(requesterRoleMatches[0].RoleName ?? "").trim().toLowerCase();
    const isAdministrator = requesterRoleName === "administrator";
    const isExecutiveOffice = requesterDepartmentId === "Executive_Office" || requesterDepartmentName === "executive office";
    const isHumanResources = requesterDepartmentId === "Human_Resources" || requesterDepartmentName === "human resources";
    const isDirector = requesterRoleName === "director" || String(requester.Position ?? "").trim().toLowerCase() === "director";

    if (!isAdministrator && !isExecutiveOffice && !isHumanResources && !isDirector) {
      return response(403, { error: "You do not have permission to edit employee records." });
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
        error: "Employee data must be a valid object.",
      });
    }

    const employeeId = String(body.employeeId ?? "").trim();

    if (!employeeId) {
      return response(400, {
        error: "An employee ID is required.",
      });
    }

    const matches = [];

    employeeRows.slice(1).forEach((row, index) => {
      if (
        getColumn(row, employeeHeaders, "EmployeeID") === employeeId
      ) {
        matches.push({
          row,
          sheetRowNumber: index + 2,
        });
      }
    });

    if (matches.length !== 1) {
      return response(matches.length === 0 ? 404 : 409, {
        error:
          matches.length === 0
            ? "Employee account could not be found."
            : "Duplicate employee IDs were found. No changes were made.",
      });
    }

    const { row, sheetRowNumber } = matches[0];

    const targetDepartmentId = getColumn(row, employeeHeaders, "DepartmentID");
    const requestedPosition = String(body.position ?? "").trim();
    const requestedTitle = String(body.title ?? "").trim();
    const originalPosition = getColumn(row, employeeHeaders, "Position");
    const originalTitle = getColumn(row, employeeHeaders, "Title");

    // Directors can edit only Position and Title for employees in their own department.
    if (!isAdministrator && !isExecutiveOffice && !isHumanResources) {
      if (!isDirector || targetDepartmentId !== requesterDepartmentId) {
        return response(403, { error: "Directors may only edit employees assigned to their own department." });
      }
      const restrictedChanges = [
        ["firstName", getColumn(row, employeeHeaders, "FirstName")],
        ["lastName", getColumn(row, employeeHeaders, "LastName")],
        ["username", getColumn(row, employeeHeaders, "Username")],
        ["departmentId", targetDepartmentId],
        ["roleId", getColumn(row, employeeHeaders, "RoleID")],
        ["accountStatus", getColumn(row, employeeHeaders, "AccountStatus")],
      ];
      if (restrictedChanges.some(([key, current]) => String(body[key] ?? "").trim() !== current) ||
          (body.newPassword && String(body.newPassword).length > 0)) {
        return response(403, { error: "Directors may only change an employee's Position and Title. Account, department, and system permissions are restricted." });
      }
      if (!requestedPosition || requestedPosition.length > 150 || requestedTitle.length > 150) {
        return response(400, { error: "A valid Position and Title are required." });
      }
      if (employeeHeaders.indexOf("Title") === -1) {
        return response(409, { error: "The Employees worksheet must include a Title column before Directors can edit employee titles." });
      }
      const updatedDirectorRow = [...row];
      while (updatedDirectorRow.length < employeeHeaders.length) updatedDirectorRow.push("");
      updatedDirectorRow[employeeHeaders.indexOf("Position")] = requestedPosition;
      updatedDirectorRow[employeeHeaders.indexOf("Title")] = requestedTitle;
      if (employeeHeaders.includes("UpdatedAt")) updatedDirectorRow[employeeHeaders.indexOf("UpdatedAt")] = new Date().toISOString();
      await updateSheetRow(`'Employees'!A${sheetRowNumber}:${columnLetter(employeeHeaders.length)}${sheetRowNumber}`, [updatedDirectorRow]);
      return response(200, { success: true, message: "Employee Position and Title updated successfully." });
    }

    // HR may manage HR employees' Position, Title, and active status. Across other departments,
    // HR's employee-edit permission is limited to appointing a department head.
    if (isHumanResources && !isAdministrator && !isExecutiveOffice) {
      const requestedDepartment = String(body.departmentId ?? "").trim();
      const requestedRole = String(body.roleId ?? "").trim();
      const requestedStatus = String(body.accountStatus ?? "").trim();
      const hrTarget = targetDepartmentId === requesterDepartmentId;
      const isHeadAppointment = !hrTarget && requestedPosition.toLowerCase() === "director" &&
        requestedDepartment === targetDepartmentId &&
        requestedRole === getColumn(row, employeeHeaders, "RoleID") &&
        requestedTitle === originalTitle &&
        requestedStatus === getColumn(row, employeeHeaders, "AccountStatus") &&
        String(body.firstName ?? "").trim() === getColumn(row, employeeHeaders, "FirstName") &&
        String(body.lastName ?? "").trim() === getColumn(row, employeeHeaders, "LastName") &&
        normalizeUsername(body.username) === normalizeUsername(getColumn(row, employeeHeaders, "Username")) &&
        !body.newPassword;
      if (!hrTarget && !isHeadAppointment) {
        return response(403, { error: "Human Resources may manage HR employees and appoint department heads in other departments." });
      }
      if (hrTarget && (
        String(body.firstName ?? "").trim() !== getColumn(row, employeeHeaders, "FirstName") ||
        String(body.lastName ?? "").trim() !== getColumn(row, employeeHeaders, "LastName") ||
        normalizeUsername(body.username) !== normalizeUsername(getColumn(row, employeeHeaders, "Username")) ||
        requestedDepartment !== targetDepartmentId ||
        requestedRole !== getColumn(row, employeeHeaders, "RoleID") ||
        Boolean(body.newPassword)
      )) {
        return response(403, { error: "Human Resources may only change HR employees' Position, Title, and account status." });
      }
    }

    const targetUid = getColumn(
      row,
      employeeHeaders,
      "FirebaseUID"
    );

    const oldUsername = getColumn(
      row,
      employeeHeaders,
      "Username"
    );

    if (!targetUid || !oldUsername) {
      return response(409, {
        error: "The employee account is missing its Firebase linkage or username.",
      });
    }

    const linkedRecords = employees.filter(
      (employee) =>
        String(employee.FirebaseUID ?? "").trim() === targetUid
    );

    if (linkedRecords.length !== 1) {
      return response(409, {
        error: "This Firebase account is linked to multiple employee records.",
      });
    }

    const targetUser = await adminAuth.getUser(targetUid);

    if (
      normalizeUsername(targetUser.email) !==
      normalizeUsername(internalEmail(oldUsername))
    ) {
      return response(409, {
        error: "The Firebase account email does not match this employee's username. No changes were made.",
      });
    }

    const firstName = String(body.firstName ?? "").trim();
    const lastName = String(body.lastName ?? "").trim();
    const username = String(body.username ?? "").trim();
    const position = String(body.position ?? "").trim();
    const title = String(body.title ?? "").trim();
    const departmentId = String(body.departmentId ?? "").trim();
    const roleId = String(body.roleId ?? "").trim();
    const accountStatus = String(body.accountStatus ?? "").trim();

    const newPassword =
      typeof body.newPassword === "string"
        ? body.newPassword
        : "";

    if (!firstName || !lastName || !username || !position) {
      return response(400, {
        error: "First name, last name, username, and position are required.",
      });
    }

    if (
      employeeId.length > 100 ||
      firstName.length > 100 ||
      lastName.length > 100 ||
      position.length > 150 ||
      departmentId.length > 100 ||
      roleId.length > 100
    ) {
      return response(400, {
        error: "One or more employee fields exceed the allowed length.",
      });
    }

    if (!validUsername(username)) {
      return response(400, {
        error: "Username must be 3–40 characters and contain only letters, numbers, periods, underscores, or hyphens.",
      });
    }

    if (!departmentId || !roleId) {
      return response(400, {
        error: "A department and system role are required.",
      });
    }

    if (!["Active", "Inactive"].includes(accountStatus)) {
      return response(400, {
        error: "Account status must be Active or Inactive.",
      });
    }

    if (newPassword && !validPassword(newPassword)) {
      return response(400, {
        error: "New password must be at least 12 characters and include uppercase letters, lowercase letters, and numbers.",
      });
    }

    const normalizedUsername = normalizeUsername(username);

    const duplicateUsername = employees.some(
      (employee) =>
        String(employee.EmployeeID ?? "").trim() !== employeeId &&
        normalizeUsername(employee.Username) === normalizedUsername
    );

    if (duplicateUsername) {
      return response(409, {
        error: "That username is already assigned to another employee.",
      });
    }

    const departmentMatches = departments.filter(
      (item) =>
        String(item.DepartmentID ?? "").trim() === departmentId
    );

    if (
      departmentMatches.length !== 1 ||
      !isActive(departmentMatches[0]?.IsActive)
    ) {
      return response(400, {
        error:
          departmentMatches.length > 1
            ? "Duplicate department IDs were found. Resolve them before updating this employee."
            : "The selected department does not exist or is inactive.",
      });
    }

    const department = departmentMatches[0];

    const roleMatches = roles.filter(
      (item) => String(item.RoleID ?? "").trim() === roleId
    );

    if (
      roleMatches.length !== 1 ||
      !isActive(roleMatches[0]?.IsActive)
    ) {
      return response(400, {
        error:
          roleMatches.length > 1
            ? "Duplicate system role IDs were found. Resolve them before updating this employee."
            : "The selected system role does not exist or is inactive.",
      });
    }

    const role = roleMatches[0];

    const targetIsAdministrator =
      String(role.RoleName ?? "").trim().toLowerCase() ===
      "administrator";

    const currentRoleId = getColumn(row, employeeHeaders, "RoleID");
    const currentRoleMatches = roles.filter(
      (item) =>
        String(item.RoleID ?? "").trim() === currentRoleId
    );

    if (currentRoleMatches.length !== 1) {
      return response(409, {
        error:
          "The employee's current system role could not be uniquely verified. Resolve duplicate or missing role records before updating this employee.",
      });
    }

    const currentlyAdministrator =
      String(currentRoleMatches[0].RoleName ?? "").trim().toLowerCase() ===
      "administrator";

    if (
      (targetIsAdministrator || currentlyAdministrator) &&
      !isAdministrator &&
      !isExecutiveOffice
    ) {
      return response(403, {
        error: "Only an existing Administrator can modify an Administrator account or assign the Administrator role.",
      });
    }

    if (
      targetUid === decodedToken.uid &&
      accountStatus !== "Active"
    ) {
      return response(400, {
        error: "You cannot deactivate your own account.",
      });
    }

    const newEmail = internalEmail(normalizedUsername);
    const emailChanged =
      normalizeUsername(newEmail) !==
      normalizeUsername(targetUser.email);

    if (emailChanged) {
      try {
        await adminAuth.getUserByEmail(newEmail);

        return response(409, {
          error: "That username is already linked to a Firebase account.",
        });
      } catch (error) {
        if (error.code !== "auth/user-not-found") {
          throw error;
        }
      }
    }

    const oldClaims = targetUser.customClaims || {};
    const oldSheetRow = [...row];

    const updatedRow = [...row];

    while (updatedRow.length < employeeHeaders.length) {
      updatedRow.push("");
    }

    const setColumn = (name, value) => {
      const index = employeeHeaders.indexOf(name);

      if (index !== -1) {
        updatedRow[index] = value;
      }
    };

    const now = new Date().toISOString();

    setColumn("Username", normalizedUsername);
    setColumn("FirstName", firstName);
    setColumn("LastName", lastName);
    setColumn("Email", newEmail);
    setColumn("DepartmentID", departmentId);
    setColumn("Position", position);
    if (employeeHeaders.includes("Title")) setColumn("Title", title);
    setColumn("RoleID", roleId);
    setColumn("AccountStatus", accountStatus);
    setColumn("UpdatedAt", now);

    const newClaims = {
      ...oldClaims,
      role: role.RoleName,
      roleId,
      department: department.DepartmentName,
      departmentId,
      username: normalizedUsername,
    };

    const existingMustChangePassword =
      oldClaims.mustChangePassword === true ||
      isActive(
        getColumn(row, employeeHeaders, "MustChangePassword")
      );

    if (newPassword) {
      const passwordChangeMarker = Date.now();

      newClaims.mustChangePassword = true;
      newClaims.mustChangePasswordAt = passwordChangeMarker;

      setColumn("MustChangePassword", "TRUE");
    } else if (existingMustChangePassword) {
      newClaims.mustChangePassword = true;
    } else {
      delete newClaims.mustChangePassword;
      delete newClaims.mustChangePasswordAt;
    }

    const firebaseUpdates = {
      email: newEmail,
      displayName: `${firstName} ${lastName}`,
      disabled: accountStatus !== "Active",
    };

    // The password is deliberately excluded here. It is applied only
    // after the employee record and account metadata are saved.
    rollbackContext = {
      targetUid,
      targetUser,
      oldClaims,
      oldSheetRow,
      sheetRowNumber,
      headerCount: employeeHeaders.length,
      sheetUpdated: false,
      passwordUpdateAttempted: false,
    };

    await adminAuth.updateUser(targetUid, firebaseUpdates);
    await adminAuth.setCustomUserClaims(targetUid, newClaims);

    // Mark the write as potentially applied before awaiting it. Google Sheets
    // can complete a write even if the client receives a timeout.
    rollbackContext.sheetUpdated = true;

    await updateSheetRow(
      `'Employees'!A${sheetRowNumber}:${columnLetter(employeeHeaders.length)}${sheetRowNumber}`,
      [updatedRow.slice(0, employeeHeaders.length)]
    );

    // Apply a manually assigned password last. At this point, the
    // mandatory-change flag and timestamp are already stored.
    if (newPassword) {
      // Firebase may apply the new password even if the request times out.
      // Preserve the required-change marker when the result is ambiguous.
      rollbackContext.passwordUpdateAttempted = true;

      await adminAuth.updateUser(targetUid, {
        password: newPassword,
      });
    }

    rollbackContext = null;

    return response(200, {
      success: true,
      message: "Employee account updated successfully.",
      employee: {
        employeeId,
        username: normalizedUsername,
        fullName: `${firstName} ${lastName}`,
        position,
        department: department.DepartmentName,
        role: role.RoleName,
        accountStatus,
        passwordChanged: Boolean(newPassword),
        mustChangePassword: Boolean(newPassword),
      },
    });
  } catch (error) {
    console.error("Update employee error:", error.message);

    if (rollbackContext?.passwordUpdateAttempted) {
      console.error(
        "Employee password update outcome is ambiguous; preserving the mandatory-change state."
      );
    } else if (rollbackContext) {
      // Restore the worksheet and Firebase independently. A failure in one
      // compensation must not prevent an attempt to restore the other.
      if (rollbackContext.sheetUpdated) {
        try {
          await restoreSheetRow(
            rollbackContext.sheetRowNumber,
            rollbackContext.oldSheetRow,
            rollbackContext.headerCount
          );
        } catch (rollbackSheetError) {
          console.error(
            "Employee worksheet rollback failed:",
            rollbackSheetError.message
          );
        }
      }

      try {
        await restoreFirebaseUser(
          rollbackContext.targetUid,
          rollbackContext.targetUser,
          rollbackContext.oldClaims
        );
      } catch (rollbackFirebaseError) {
        console.error(
          "Employee Firebase rollback failed:",
          rollbackFirebaseError.message
        );
      }
    }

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

    if (error.code === "auth/email-already-exists") {
      return response(409, {
        error: "That username is already linked to a Firebase account.",
      });
    }

    return response(500, {
      error: "Unable to update the employee account. No successful update was confirmed.",
    });
  }
};
