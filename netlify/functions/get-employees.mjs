import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

const AUTHORIZED_DEPARTMENTS = new Set([
  "Executive_Office",
  "Human_Resources",
]);

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function rowsToObjects(rows) {
  if (!rows || rows.length < 2) return [];

  const columns = rows[0];

  return rows.slice(1).map((row) => {
    const record = {};

    columns.forEach((column, index) => {
      record[String(column).trim()] = row[index] ?? "";
    });

    return record;
  });
}

function isActive(status) {
  return ["active", "true", "yes", "1"].includes(
    String(status ?? "").trim().toLowerCase()
  );
}

function normalize(value) {
  return String(value ?? "").trim();
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers,
      body: "",
    };
  }

  if (event.httpMethod !== "GET") {
    return jsonResponse(405, {
      error: "Method not allowed.",
    });
  }

  try {
    const authorization =
      event.headers?.authorization ||
      event.headers?.Authorization ||
      "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return jsonResponse(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);

    // Retrieve employee records and lookup information.
    // Employees now extends through column O for AvatarURL.
    const [employeeRows, departmentRows, roleRows] =
      await Promise.all([
        getSheetRows("'Employees'!A1:Z"),
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
      ]);

    if (!employeeRows.length) {
      return jsonResponse(500, {
        error: "Employee worksheet headers could not be loaded.",
      });
    }

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    // Identify the authenticated employee using their Firebase UID.
    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return jsonResponse(403, {
        error:
          "Your account could not be uniquely matched to an employee record.",
      });
    }

    const requestingEmployee = matchingEmployees[0];

    // Only active employees can access the Staff Directory.
    if (!isActive(requestingEmployee.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    const requesterRoleMatches = roles.filter(
      (role) =>
        normalize(role.RoleID) === normalize(requestingEmployee.RoleID)
    );
    const requesterDepartmentMatches = departments.filter(
      (department) =>
        normalize(department.DepartmentID) ===
        normalize(requestingEmployee.DepartmentID)
    );

    if (
      requesterRoleMatches.length !== 1 ||
      requesterDepartmentMatches.length !== 1
    ) {
      return jsonResponse(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const departmentIdCounts = new Map();
    for (const department of departments) {
      const departmentId = normalize(department.DepartmentID);
      if (!departmentId) continue;
      departmentIdCounts.set(
        departmentId,
        (departmentIdCounts.get(departmentId) || 0) + 1
      );
    }

    const roleIdCounts = new Map();
    for (const role of roles) {
      const roleId = normalize(role.RoleID);
      if (!roleId) continue;
      roleIdCounts.set(roleId, (roleIdCounts.get(roleId) || 0) + 1);
    }

    const departmentMap = new Map(
      departments
        .filter((department) => {
          const id = normalize(department.DepartmentID);
          return id && departmentIdCounts.get(id) === 1;
        })
        .map((department) => [
          normalize(department.DepartmentID),
          normalize(department.DepartmentName),
        ])
    );

    const roleMap = new Map(
      roles
        .filter((role) => {
          const id = normalize(role.RoleID);
          return id && roleIdCounts.get(id) === 1;
        })
        .map((role) => [
          normalize(role.RoleID),
          normalize(role.RoleName),
        ])
    );

    // Determine permissions from the employee's current database record.
    // Administrator is a system role, not a department.
    const requestingRole = normalize(requesterRoleMatches[0].RoleName);

    const isAdministrator =
      requestingRole.toLowerCase() === "administrator";

    const requesterDepartmentName = normalize(requesterDepartmentMatches[0].DepartmentName).toLowerCase();
    const isExecutiveOffice =
      normalize(requestingEmployee.DepartmentID) === "Executive_Office" ||
      requesterDepartmentName === "executive office";
    const isHumanResources =
      normalize(requestingEmployee.DepartmentID) === "Human_Resources" ||
      requesterDepartmentName === "human resources";
    const isAuthorizedDepartment =
      AUTHORIZED_DEPARTMENTS.has(normalize(requestingEmployee.DepartmentID)) ||
      isExecutiveOffice || isHumanResources;

    const isDirector =
      normalize(requestingEmployee.Position).toLowerCase() === "director" ||
      requestingRole.toLowerCase() === "director";
    const canManageEmployees =
      isAdministrator || isAuthorizedDepartment || isDirector;
    const canCreateEmployees =
      isAdministrator || isExecutiveOffice || isHumanResources;

    // Exclude duplicate EmployeeIDs so the directory does not present
    // ambiguous employee records as separate, valid identities.
    const employeeIdCounts = new Map();
    for (const employee of employees) {
      const employeeId = normalize(employee.EmployeeID);
      if (!employeeId) continue;
      employeeIdCounts.set(
        employeeId,
        (employeeIdCounts.get(employeeId) || 0) + 1
      );
    }

    // Return directory information without exposing Firebase UIDs.
    const directory = employees
      .filter((employee) => {
        const employeeId = normalize(employee.EmployeeID);
        return employeeId && employeeIdCounts.get(employeeId) === 1;
      })
      .map((employee) => ({
      employeeId: employee.EmployeeID,
      username: employee.Username,
      firstName: employee.FirstName,
      lastName: employee.LastName,
      fullName: [employee.FirstName, employee.LastName]
        .filter(Boolean)
        .join(" "),
      position: employee.Position,
      title: employee.Title || "",
      departmentId: employee.DepartmentID,
      department:
        departmentMap.get(normalize(employee.DepartmentID)) ||
        "Unassigned",
      roleId: employee.RoleID,
      role:
        roleMap.get(normalize(employee.RoleID)) ||
        "Unassigned",
      accountStatus: employee.AccountStatus,
      createdAt: employee.CreatedAt,
      avatarUrl: employee.AvatarURL || "",
    }));

    return jsonResponse(200, {
      success: true,
      employees: directory,
      permissions: {
        canViewDirectory: true,
        canManageEmployees,
        canCreateEmployees,
        canEditOwnDepartment: isDirector && !isAdministrator && !isAuthorizedDepartment,
        departmentId: normalize(requestingEmployee.DepartmentID),
        isDirector,
        isHumanResources,
        isAdministrator,
      },
    });
  } catch (error) {
    console.error("Get employees error:", error);

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return jsonResponse(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to retrieve employee records.",
    });
  }
};