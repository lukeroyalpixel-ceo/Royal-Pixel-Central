
import { randomUUID } from "node:crypto";
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  appendSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
};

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
  return index === -1 ? "" : String(row[index] ?? "").trim();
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
    return response(405, { error: "Method not allowed." });
  }

  let createdUser = null;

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

    if (decodedToken.role !== "Administrator") {
      return response(403, {
        error: "Administrator access required.",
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

    const username = String(body.username || "")
      .trim()
      .toLowerCase();

    const temporaryPassword = String(
      body.temporaryPassword || ""
    );

    const displayName = String(body.displayName || "").trim();
    const position = String(body.position || "").trim();
    const departmentId = String(body.departmentId || "").trim();
    const roleId = String(body.roleId || "").trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return response(400, {
        error: "Username must be 3–32 characters and use only letters, numbers, periods, underscores, or hyphens.",
      });
    }

    if (temporaryPassword.length < 12) {
      return response(400, {
        error: "Temporary passwords must contain at least 12 characters.",
      });
    }

    if (
      !displayName ||
      !position ||
      !departmentId ||
      !roleId
    ) {
      return response(400, {
        error: "Full name, position, department, and system role are required.",
      });
    }

    // Read department and role records.
    const [departmentRows, roleRows, employeeRows] =
      await Promise.all([
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
        getSheetRows("'Employees'!A1:N"),
      ]);

    if (
      !departmentRows.length ||
      !roleRows.length ||
      !employeeRows.length
    ) {
      return response(500, {
        error: "Required worksheet headers could not be loaded.",
      });
    }

    const departmentHeaders = departmentRows[0];
    const roleHeaders = roleRows[0];
    const employeeHeaders = employeeRows[0];

    const department = departmentRows.slice(1).find(
      (row) =>
        getColumn(row, departmentHeaders, "DepartmentID") ===
        departmentId
    );

    if (!department || !isActive(
      getColumn(department, departmentHeaders, "IsActive")
    )) {
      return response(400, {
        error: "The selected department does not exist or is inactive.",
      });
    }

    const role = roleRows.slice(1).find(
      (row) =>
        getColumn(row, roleHeaders, "RoleID") === roleId
    );

    if (!role || !isActive(
      getColumn(role, roleHeaders, "IsActive")
    )) {
      return response(400, {
        error: "The selected system role does not exist or is inactive.",
      });
    }

    const requiredEmployeeColumns = [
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
      "CreatedAt",
      "UpdatedAt",
      "LastLogin",
    ];

    if (
      !requiredEmployeeColumns.every((column) =>
        employeeHeaders.includes(column)
      )
    ) {
      return response(500, {
        error: "The Employees worksheet is missing required columns.",
      });
    }

    const internalEmail =
      `${username}@login.royalpixel.invalid`;

    const now = new Date().toISOString();
    const nameParts = displayName.split(/\s+/);
    const firstName = nameParts.shift() || "";
    const lastName = nameParts.join(" ");

    // Create Firebase account.
    createdUser = await adminAuth.createUser({
      email: internalEmail,
      password: temporaryPassword,
      displayName,
      disabled: false,
    });

    // Set initial employee claims.
    await adminAuth.setCustomUserClaims(createdUser.uid, {
      role: getColumn(role, roleHeaders, "RoleName"),
      roleId,
      department: getColumn(
        department,
        departmentHeaders,
        "DepartmentName"
      ),
      departmentId,
      username,
      mustChangePassword: true,
    });

    // Build the employee row using the actual sheet header order.
    const employeeRecord = {
      EmployeeID: randomUUID(),
      FirebaseUID: createdUser.uid,
      Username: username,
      FirstName: firstName,
      LastName: lastName,
      Email: "",
      DepartmentID: departmentId,
      Position: position,
      RoleID: roleId,
      AccountStatus: "Active",
      MustChangePassword: "TRUE",
      CreatedAt: now,
      UpdatedAt: now,
      LastLogin: "",
    };

    const employeeValues = employeeHeaders.map(
      (column) => employeeRecord[column] ?? ""
    );

    // Save employee record to Google Sheets.
    await appendSheetRow(
      "'Employees'!A:N",
      employeeValues
    );

    return response(201, {
      success: true,
      message: "Employee account created successfully.",
      employee: {
        employeeId: employeeRecord.EmployeeID,
        uid: createdUser.uid,
        username,
        displayName,
        position,
        departmentId,
        department: employeeRecord.DepartmentID,
        roleId,
        mustChangePassword: true,
      },
    });
  } catch (error) {
    console.error("Employee creation failed:", error);

    // Roll back the Firebase account if creation was incomplete.
    if (createdUser) {
      try {
        await adminAuth.deleteUser(createdUser.uid);
      } catch (rollbackError) {
        console.error(
          "Employee account rollback failed:",
          rollbackError
        );
      }
    }

    if (error.code === "auth/email-already-exists") {
      return response(409, {
        error: "That username is already in use.",
      });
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

    return response(500, {
      error: "Unable to create employee account.",
    });
  }
};
