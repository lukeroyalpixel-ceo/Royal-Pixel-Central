
import { randomBytes, randomUUID } from "node:crypto";
import { adminAuth } from "./utils/firebase-admin.mjs";
import { sendDiscordNotification } from "./utils/discord-notifications.mjs";
import {
  getSheetRows,
  appendSheetRow,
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

  let createdUser = null;
  let employeeRecordSaved = false;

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

    const [departmentRows, roleRows, employeeRows] =
      await Promise.all([
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
        getSheetRows("'Employees'!A1:Z"),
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
    const isExecutiveOffice =
      getColumn(requestingEmployee, employeeHeaders, "DepartmentID") === "Executive_Office" ||
      getColumn(requestingDepartmentMatches[0], departmentHeaders, "DepartmentName").toLowerCase() === "executive office";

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

    if (!employeeHeaders.includes("Title")) {
      employeeHeaders.push("Title");
      await updateSheetRow("'Employees'!A1:Z1", [employeeHeaders]);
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
        error: "Request body must be a JSON object.",
      });
    }

    const username = String(body.username ?? "")
      .trim()
      .toLowerCase();

    const displayName = String(body.displayName ?? "").trim();
    const position = String(body.position ?? "").trim();
    const title = String(body.title ?? "").trim();
    const departmentId = String(body.departmentId ?? "").trim();
    const roleId = String(body.roleId ?? "").trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return response(400, {
        error: "Username must be 3–32 characters and use only letters, numbers, periods, underscores, or hyphens.",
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

    if (
      displayName.length > 200 ||
      position.length > 150 ||
      departmentId.length > 100 ||
      roleId.length > 100
    ) {
      return response(400, {
        error: "One or more employee fields exceed the allowed length.",
      });
    }

    // Prevent duplicate usernames in the Employees worksheet.
    const usernameExists = employeeRows.slice(1).some(
      (row) =>
        getColumn(row, employeeHeaders, "Username").toLowerCase() ===
        username
    );

    if (usernameExists) {
      return response(409, {
        error: "That username is already in use.",
      });
    }

    // Validate that the selected department ID is unique and active.
    const departmentMatches = departmentRows.slice(1).filter(
      (row) =>
        getColumn(row, departmentHeaders, "DepartmentID") === departmentId
    );
    const department = departmentMatches[0];

    if (
      departmentMatches.length !== 1 ||
      !isActive(getColumn(department, departmentHeaders, "IsActive"))
    ) {
      return response(400, {
        error:
          departmentMatches.length > 1
            ? "Duplicate department IDs were found. Resolve them before creating an employee."
            : "The selected department does not exist or is inactive.",
      });
    }

    // Validate that the selected system role ID is unique and active.
    const roleMatches = roleRows.slice(1).filter(
      (row) => getColumn(row, roleHeaders, "RoleID") === roleId
    );
    const role = roleMatches[0];

    if (
      roleMatches.length !== 1 ||
      !isActive(getColumn(role, roleHeaders, "IsActive"))
    ) {
      return response(400, {
        error:
          roleMatches.length > 1
            ? "Duplicate system role IDs were found. Resolve them before creating an employee."
            : "The selected system role does not exist or is inactive.",
      });
    }

    const roleName = getColumn(role, roleHeaders, "RoleName");

    // Only an existing Administrator can grant Administrator access.
    if (
      roleName.toLowerCase() === "administrator" &&
      !isAdministrator &&
      !isExecutiveOffice
    ) {
      return response(403, {
        error: "Only an existing Administrator can assign the Administrator role.",
      });
    }

    const departmentName = getColumn(
      department,
      departmentHeaders,
      "DepartmentName"
    );

    const internalEmail =
      `${username}@login.royalpixel.invalid`;

    const temporaryPassword = generateTemporaryPassword();

    const now = new Date().toISOString();
    const nameParts = displayName.split(/\s+/);
    const firstName = nameParts.shift() || "";
    const lastName = nameParts.join(" ");

    // Create the Firebase Authentication account.
    createdUser = await adminAuth.createUser({
      email: internalEmail,
      password: temporaryPassword,
      displayName,
      disabled: false,
    });

    // Record the time after account creation.
    // Firebase must record a newer password update before
    // the mandatory password-change flag can be cleared.
    const mustChangePasswordAt = Date.now();

    // Set the employee's initial Firebase custom claims.
    await adminAuth.setCustomUserClaims(createdUser.uid, {
      role: roleName,
      roleId,
      department: departmentName,
      departmentId,
      username,
      mustChangePassword: true,
      mustChangePasswordAt,
    });

    // Build the employee record using the actual worksheet header order.
    const employeeRecord = {
      EmployeeID: randomUUID(),
      FirebaseUID: createdUser.uid,
      Username: username,
      FirstName: firstName,
      LastName: lastName,
      Email: "",
      DepartmentID: departmentId,
      Position: position,
      Title: title,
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

    // Save the employee record to Google Sheets. If the request times out
    // after Google has committed the append, verify the EmployeeID before
    // deciding whether the Firebase account can safely be deleted.
    try {
      await appendSheetRow(
        "'Employees'!A:Z",
        employeeValues
      );

      employeeRecordSaved = true;
    } catch (appendError) {
      try {
        const savedEmployeeIds = await getSheetRows("'Employees'!A:A");
        const employeeIdExists = savedEmployeeIds
          .slice(1)
          .some((row) => String(row[0] ?? "").trim() === employeeRecord.EmployeeID);

        if (employeeIdExists) {
          employeeRecordSaved = true;

          try {
            await sendDiscordNotification({
              title: "New Employee Account Created",
              description: "A new employee account was created in Royal Pixel Central.",
              fields: [
                { name: "Employee", value: displayName, inline: true },
                { name: "Username", value: username, inline: true },
                { name: "Department", value: departmentName, inline: true },
                { name: "Position", value: position, inline: true },
              ],
            });
          } catch (notificationError) {
            console.error("Employee creation Discord notification failed:", notificationError.message);
          }

          // The append was committed despite its ambiguous response. Return
          // the generated credential because the employee record is present.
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
              department: departmentName,
              roleId,
              role: roleName,
              accountStatus: "Active",
              mustChangePassword: true,
            },
            temporaryPassword,
          });
        }
      } catch (verificationError) {
        // The append outcome is unknown. Retain the Firebase account rather
        // than risk leaving a committed employee row with a deleted account.
        employeeRecordSaved = true;
        console.error(
          "Employee creation append verification failed:",
          verificationError.message
        );
      }

      throw appendError;
    }

    // Notify the connected Discord channel after the account and employee row exist.
    try {
      await sendDiscordNotification({
        title: "New Employee Account Created",
        description: "A new employee account was created in Royal Pixel Central.",
        fields: [
          { name: "Employee", value: displayName, inline: true },
          { name: "Username", value: username, inline: true },
          { name: "Department", value: departmentName, inline: true },
          { name: "Position", value: position, inline: true },
          { name: "Created By", value: [getColumn(requestingEmployee, employeeHeaders, "FirstName"), getColumn(requestingEmployee, employeeHeaders, "LastName")].filter(Boolean).join(" ") || "Authorized employee" },
        ],
      });
    } catch (notificationError) {
      console.error("Employee creation Discord notification failed:", notificationError.message);
    }

    // The temporary password is returned only in this creation response.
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
        department: departmentName,
        roleId,
        role: roleName,
        accountStatus: "Active",
        mustChangePassword: true,
      },
      temporaryPassword,
    });
  } catch (error) {
    console.error("Employee creation failed:", error.message);

    // Roll back Firebase only if the employee record was not saved.
    if (createdUser && !employeeRecordSaved) {
      try {
        await adminAuth.deleteUser(createdUser.uid);
      } catch (rollbackError) {
        console.error(
          "Firebase account rollback failed:",
          rollbackError.message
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
