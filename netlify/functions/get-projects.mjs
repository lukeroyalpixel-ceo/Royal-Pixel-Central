
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function normalize(value) {
  return String(value ?? "").trim();
}

function rowsToObjects(rows) {
  if (!rows || rows.length < 2) return [];

  const columns = rows[0];

  return rows.slice(1).map((row) => {
    const record = {};

    columns.forEach((column, index) => {
      record[normalize(column)] = row[index] ?? "";
    });

    return record;
  });
}

function isActive(status) {
  return ["active", "true", "yes", "1"].includes(
    normalize(status).toLowerCase()
  );
}

function getFullName(employee) {
  return [
    normalize(employee.FirstName),
    normalize(employee.LastName),
  ]
    .filter(Boolean)
    .join(" ");
}

function isAuthenticationError(error) {
  return [
    "auth/id-token-expired",
    "auth/invalid-id-token",
    "auth/id-token-revoked",
  ].includes(error?.code);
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
    // Authenticate the requesting employee.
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

    // Retrieve the required Google Sheets information.
    const [
      employeeRows,
      departmentRows,
      roleRows,
      projectRows,
      assignmentRows,
    ] = await Promise.all([
      getSheetRows("'Employees'!A1:O"),
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
      getSheetRows("'Projects'!A1:H"),
      getSheetRows("'ProjectAssignments'!A1:E"),
    ]);

    if (!employeeRows.length) {
      return jsonResponse(500, {
        error: "Employee worksheet headers could not be loaded.",
      });
    }

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);
    const projects = rowsToObjects(projectRows);
    const assignments = rowsToObjects(assignmentRows);

    // Identify the authenticated employee.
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

    if (!isActive(requestingEmployee.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    const employeeId = normalize(requestingEmployee.EmployeeID);
    const employeeIdMatches = employees.filter(
      (item) => normalize(item.EmployeeID) === employeeId
    );

    if (!employeeId || employeeIdMatches.length !== 1) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee ID could not be uniquely verified.",
      });
    }
    const departmentId = normalize(requestingEmployee.DepartmentID);
    const roleId = normalize(requestingEmployee.RoleID);

    // Resolve roles and departments only from unique IDs.
    const requesterRoleMatches = roles.filter(
      (role) => normalize(role.RoleID) === roleId
    );
    const requesterDepartmentMatches = departments.filter(
      (department) => normalize(department.DepartmentID) === departmentId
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

    const roleName = roleMap.get(roleId) || "";
    const departmentName = departmentMap.get(departmentId) || "";

    const normalizedRole = roleName.toLowerCase();
    const normalizedDepartment = departmentName.toLowerCase();

    // Determine project permissions.
    const isAdministrator = normalizedRole === "administrator";
    const isDirector =
      normalizedRole === "director" ||
      normalize(requestingEmployee.Position).toLowerCase() === "director";

    const isExecutiveOffice =
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      normalizedDepartment === "executive office";

    const canManageProjects =
      isAdministrator || isDirector || isExecutiveOffice;

    const canViewOrganizationProjects = canManageProjects;

    // Only use employee IDs that identify exactly one worksheet record.
    const employeeIdCounts = new Map();
    for (const employee of employees) {
      const id = normalize(employee.EmployeeID);
      if (!id) continue;
      employeeIdCounts.set(id, (employeeIdCounts.get(id) || 0) + 1);
    }

    const activeEmployees = employees.filter((employee) => {
      const id = normalize(employee.EmployeeID);
      return (
        id &&
        employeeIdCounts.get(id) === 1 &&
        isActive(employee.AccountStatus)
      );
    });

    const employeeMap = new Map(
      activeEmployees.map((employee) => [
        normalize(employee.EmployeeID),
        {
          employeeId: normalize(employee.EmployeeID),
          username: normalize(employee.Username),
          fullName: getFullName(employee),
          departmentId: normalize(employee.DepartmentID),
          department:
            departmentMap.get(normalize(employee.DepartmentID)) ||
            "Unassigned",
          position: normalize(employee.Position),
        },
      ])
    );

    // Build project assignment relationships.
    const assignmentsByProject = new Map();
    const assignedProjectIds = new Set();

    assignments.forEach((assignment) => {
      const projectId = normalize(assignment.ProjectID);
      const assignedEmployeeId = normalize(assignment.EmployeeID);

      if (!projectId || !assignedEmployeeId) return;

      if (!employeeMap.has(assignedEmployeeId)) return;

      if (!assignmentsByProject.has(projectId)) {
        assignmentsByProject.set(projectId, new Set());
      }

      assignmentsByProject.get(projectId).add(assignedEmployeeId);

      if (assignedEmployeeId === employeeId) {
        assignedProjectIds.add(projectId);
      }
    });

    // Return only projects the requesting employee is authorized to view.
    const visibleProjects = projects
      .filter((project) => {
        const projectId = normalize(project.ProjectID);

        if (!projectId) return false;

        return (
          canViewOrganizationProjects ||
          assignedProjectIds.has(projectId)
        );
      })
      .map((project) => {
        const projectId = normalize(project.ProjectID);

        const assignedEmployeeIds = [
          ...(assignmentsByProject.get(projectId) || []),
        ];

        const assignedEmployees = canViewOrganizationProjects
          ? assignedEmployeeIds
              .map((id) => employeeMap.get(id))
              .filter(Boolean)
          : [
              employeeMap.get(employeeId),
            ].filter(Boolean);

        return {
          projectId,
          projectName: normalize(project.ProjectName),
          description: normalize(project.Description),
          status: normalize(project.Status),
          startDate: normalize(project.StartDate),
          targetDate: normalize(project.TargetDate),
          createdAt: normalize(project.CreatedAt),
          updatedAt: normalize(project.UpdatedAt),
          assignedEmployees,
          assignedEmployeeCount: assignedEmployees.length,
        };
      });

    // Only authorized project managers receive the employee selection list.
    const employeeOptions = canManageProjects
      ? activeEmployees
          .map((employee) => ({
            employeeId: normalize(employee.EmployeeID),
            username: normalize(employee.Username),
            fullName: getFullName(employee),
            departmentId: normalize(employee.DepartmentID),
            department:
              departmentMap.get(normalize(employee.DepartmentID)) ||
              "Unassigned",
            position: normalize(employee.Position),
          }))
          .sort((a, b) =>
            a.fullName.localeCompare(b.fullName)
          )
      : [];

    return jsonResponse(200, {
      success: true,

      employee: {
        employeeId,
        username: normalize(requestingEmployee.Username),
        fullName: getFullName(requestingEmployee),
        role: roleName,
        department: departmentName || "Unassigned",
      },

      permissions: {
        isAdministrator,
        isDirector,
        isExecutiveOffice,
        canManageProjects,
        canViewOrganizationProjects,
      },

      projects: visibleProjects,

      employeeOptions,
    });
  } catch (error) {
    console.error("Get projects error:", error);

    if (isAuthenticationError(error)) {
      return jsonResponse(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to retrieve project information.",
    });
  }
};
