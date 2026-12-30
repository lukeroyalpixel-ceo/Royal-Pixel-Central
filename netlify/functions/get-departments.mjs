
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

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

function normalize(value) {
  return String(value ?? "").trim();
}

function isActive(status) {
  return ["active", "true", "yes", "1"].includes(
    normalize(status).toLowerCase()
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

    const [departmentRows, employeeRows, roleRows] = await Promise.all([
      getSheetRows("'Departments'!A1:Z"),
      getSheetRows("'Employees'!A1:Z"),
      getSheetRows("'Roles'!A1:E"),
    ]);

    if (!departmentRows.length || !employeeRows.length || !roleRows.length) {
      return jsonResponse(500, {
        error: "Department or employee worksheet headers could not be loaded.",
      });
    }

    const departments = rowsToObjects(departmentRows);
    const employees = rowsToObjects(employeeRows);
    const roles = rowsToObjects(roleRows);

    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return jsonResponse(403, {
        error: "Your account could not be matched to an employee record.",
      });
    }

    const requestingEmployee = matchingEmployees[0];

    if (!isActive(requestingEmployee.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    // Only include employees whose EmployeeID uniquely identifies one
    // worksheet record. Duplicate or blank IDs must not create duplicate
    // department members or cause an ambiguous director assignment.
    const employeeIdCounts = new Map();

    for (const employee of employees) {
      const employeeId = normalize(employee.EmployeeID);
      if (!employeeId) continue;

      employeeIdCounts.set(
        employeeId,
        (employeeIdCounts.get(employeeId) || 0) + 1
      );
    }

    const activeEmployees = employees.filter((employee) => {
      const employeeId = normalize(employee.EmployeeID);

      return (
        employeeId &&
        employeeIdCounts.get(employeeId) === 1 &&
        isActive(employee.AccountStatus)
      );
    });

    const departmentIdCounts = new Map();

    for (const department of departments) {
      const departmentId = normalize(department.DepartmentID);
      if (!departmentId) continue;

      departmentIdCounts.set(
        departmentId,
        (departmentIdCounts.get(departmentId) || 0) + 1
      );
    }

    // Hide duplicated department IDs rather than merging unrelated records.
    const departmentDirectory = departments
      .filter((department) => {
        const departmentId = normalize(department.DepartmentID);
        return (
          departmentId &&
          departmentIdCounts.get(departmentId) === 1
        );
      })
      .map((department) => {
      const departmentId = normalize(department.DepartmentID);

      const departmentEmployees = activeEmployees
        .filter(
          (employee) =>
            normalize(employee.DepartmentID) === departmentId
        )
        .map((employee) => ({
          employeeId: normalize(employee.EmployeeID),
          firstName: normalize(employee.FirstName),
          lastName: normalize(employee.LastName),
          fullName: [
            normalize(employee.FirstName),
            normalize(employee.LastName),
          ]
            .filter(Boolean)
            .join(" "),
          position: normalize(employee.Position),
          role: normalize(roles.find((role) => normalize(role.RoleID) === normalize(employee.RoleID))?.RoleName),
        }));

      const designatedHeadId = normalize(department.DepartmentHeadEmployeeID);
      const directors = departmentEmployees.filter(
        (employee) => employee.position.toLowerCase() === "director" || employee.role.toLowerCase() === "director"
      );

      // A designated department head takes precedence. Legacy departments
      // without the new column continue using the existing unique-Director rule.
      const director = designatedHeadId
        ? departmentEmployees.find((employee) => employee.employeeId === designatedHeadId) || null
        : directors.length === 1 ? directors[0] : null;

      const members = director
        ? departmentEmployees.filter((employee) => employee.employeeId !== director.employeeId)
        : departmentEmployees;

      return {
        departmentId,
        departmentName: normalize(department.DepartmentName),
        description: normalize(department.Description),
        isActive: isActive(department.IsActive),
        director,
        members,
        memberCount: members.length,
      };
    });

    const requestingDepartmentMatches = departments.filter(
      (department) =>
        normalize(department.DepartmentID) ===
        normalize(requestingEmployee.DepartmentID)
    );

    if (requestingDepartmentMatches.length !== 1) {
      return jsonResponse(403, {
        error: "Your employee department could not be matched to a unique department record.",
      });
    }

    const requesterRoleMatches = roles.filter(
      (role) => normalize(role.RoleID) === normalize(requestingEmployee.RoleID)
    );
    const requesterRole = requesterRoleMatches.length === 1 ? normalize(requesterRoleMatches[0].RoleName).toLowerCase() : "";
    const requesterDepartment = requestingDepartmentMatches[0];
    const requesterDepartmentName = normalize(requesterDepartment.DepartmentName).toLowerCase();
    const isAdministrator = requesterRole === "administrator";
    const isExecutiveOffice = normalize(requestingEmployee.DepartmentID) === "Executive_Office" || requesterDepartmentName === "executive office";
    const isHumanResources = normalize(requestingEmployee.DepartmentID) === "Human_Resources" || requesterDepartmentName === "human resources";

    return jsonResponse(200, {
      success: true,
      departments: departmentDirectory,
      permissions: {
        canEditDepartmentDetails: isAdministrator || isExecutiveOffice,
        canChangeDepartmentHeads: isAdministrator || isExecutiveOffice || isHumanResources,
      },
    });
  } catch (error) {
    console.error("Get departments error:", error);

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
      error: "Unable to retrieve department records.",
    });
  }
};
