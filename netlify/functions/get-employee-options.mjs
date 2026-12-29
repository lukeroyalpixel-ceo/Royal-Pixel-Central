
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

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function normalize(value) {
  return String(value ?? "").trim();
}

function isActive(value) {
  return ["true", "yes", "1", "active"].includes(
    normalize(value).toLowerCase()
  );
}

function rowsToObjects(rows) {
  if (!rows || rows.length < 2) return [];

  const columnHeaders = rows[0];

  return rows.slice(1).map((row) => {
    const record = {};

    columnHeaders.forEach((column, index) => {
      record[normalize(column)] = row[index] ?? "";
    });

    return record;
  });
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
    return response(405, {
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
      return response(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);

    // Load current employee, department, and role records.
    const [employeeRows, departmentRows, roleRows] =
      await Promise.all([
        getSheetRows("'Employees'!A1:O"),
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
      ]);

    if (
      !employeeRows.length ||
      !departmentRows.length ||
      !roleRows.length
    ) {
      return response(500, {
        error: "Required employee, department, or role worksheets are missing.",
      });
    }

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    // Verify the authenticated employee against the current database.
    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return response(403, {
        error: "Your account could not be uniquely matched to an employee record.",
      });
    }

    const requestingEmployee = matchingEmployees[0];

    if (!isActive(requestingEmployee.AccountStatus)) {
      return response(403, {
        error: "Your employee account is not active.",
      });
    }

    // Determine Administrator status only when the role ID is unique.
    const roleMatches = roles.filter(
      (role) =>
        normalize(role.RoleID) === normalize(requestingEmployee.RoleID)
    );
    const departmentMatches = departments.filter(
      (department) =>
        normalize(department.DepartmentID) ===
        normalize(requestingEmployee.DepartmentID)
    );

    if (
      roleMatches.length !== 1 ||
      departmentMatches.length !== 1
    ) {
      return response(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const currentRole = normalize(roleMatches[0].RoleName);

    const isAdministrator =
      currentRole.toLowerCase() === "administrator";

    const isAuthorizedDepartment = AUTHORIZED_DEPARTMENTS.has(
      normalize(requestingEmployee.DepartmentID)
    );

    const hasAccess =
      isAdministrator || isAuthorizedDepartment;

    if (!hasAccess) {
      return response(403, {
        error: "Executive Office or Human Resources access required.",
      });
    }

    const departmentIdCounts = new Map();
    for (const department of departments) {
      const id = normalize(department.DepartmentID);
      if (!id) continue;
      departmentIdCounts.set(id, (departmentIdCounts.get(id) || 0) + 1);
    }

    const roleIdCounts = new Map();
    for (const role of roles) {
      const id = normalize(role.RoleID);
      if (!id) continue;
      roleIdCounts.set(id, (roleIdCounts.get(id) || 0) + 1);
    }

    // Return only active records with unambiguous IDs.
    const activeDepartments = departments
      .filter((department) => {
        const id = normalize(department.DepartmentID);
        return (
          isActive(department.IsActive) &&
          id &&
          departmentIdCounts.get(id) === 1
        );
      })
      .map((department) => ({
        id: normalize(department.DepartmentID),
        name: normalize(department.DepartmentName),
      }))
      .filter((department) => department.name);

    // Only Administrators may see or assign the Administrator role.
    const activeRoles = roles
      .filter((role) => {
        const id = normalize(role.RoleID);
        return (
          isActive(role.IsActive) &&
          id &&
          roleIdCounts.get(id) === 1
        );
      })
      .filter((role) => {
        const roleName = normalize(role.RoleName).toLowerCase();
        return isAdministrator || roleName !== "administrator";
      })
      .map((role) => ({
        id: normalize(role.RoleID),
        name: normalize(role.RoleName),
      }))
      .filter((role) => role.name);

    return response(200, {
      success: true,
      departments: activeDepartments,
      roles: activeRoles,
      permissions: {
        canManageEmployees: true,
        isAdministrator,
      },
    });
  } catch (error) {
    console.error("Employee options retrieval failed:", error);

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return response(401, {
        error: "Your session is invalid or expired.",
      });
    }

    return response(500, {
      error: "Unable to retrieve departments and roles.",
    });
  }
};
