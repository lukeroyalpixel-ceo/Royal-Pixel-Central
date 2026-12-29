
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";
const HR_DEPARTMENT_ID = "Human_Resources";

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

function isPending(status) {
  const value = normalize(status).toLowerCase();

  return (
    value === "pending" ||
    value === "submitted" ||
    value === "under review" ||
    value === "awaiting review" ||
    value.startsWith("pending ")
  );
}

function isActiveProject(status) {
  const value = normalize(status).toLowerCase();

  if (!value) return false;

  const inactiveStatuses = [
    "released",
    "completed",
    "cancelled",
    "canceled",
    "on hold",
    "archived",
  ];

  return !inactiveStatuses.includes(value);
}

function sortByDateDescending(items) {
  return [...items].sort((a, b) => {
    const dateA = new Date(a.submittedAt || 0).getTime() || 0;
    const dateB = new Date(b.submittedAt || 0).getTime() || 0;

    return dateB - dateA;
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

    // Retrieve the information required by the Dashboard.
    const [
      employeeRows,
      departmentRows,
      roleRows,
      projectRows,
      assignmentRows,
      applicationRows,
      requestRows,
      passwordResetRows,
    ] = await Promise.all([
      getSheetRows("'Employees'!A1:O"),
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
      getSheetRows("'Projects'!A1:H"),
      getSheetRows("'ProjectAssignments'!A1:E"),
      getSheetRows("'Applications'!A1:J"),
      getSheetRows("'Requests'!A1:J"),
      getSheetRows("'PasswordResetRequests'!A1:J"),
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
    const applications = rowsToObjects(applicationRows);
    const requests = rowsToObjects(requestRows);
    const passwordResetRequests = rowsToObjects(passwordResetRows);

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

    // Resolve current role and department information only from unique IDs.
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

    const departmentIdCountsForLookup = new Map();
    for (const department of departments) {
      const id = normalize(department.DepartmentID);
      if (!id) continue;
      departmentIdCountsForLookup.set(
        id,
        (departmentIdCountsForLookup.get(id) || 0) + 1
      );
    }

    const roleIdCountsForLookup = new Map();
    for (const role of roles) {
      const id = normalize(role.RoleID);
      if (!id) continue;
      roleIdCountsForLookup.set(
        id,
        (roleIdCountsForLookup.get(id) || 0) + 1
      );
    }

    const departmentMap = new Map(
      departments
        .filter((department) => {
          const id = normalize(department.DepartmentID);
          return id && departmentIdCountsForLookup.get(id) === 1;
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
          return id && roleIdCountsForLookup.get(id) === 1;
        })
        .map((role) => [
          normalize(role.RoleID),
          normalize(role.RoleName),
        ])
    );

    const requestingRole = roleMap.get(roleId) || "";
    const requestingDepartment =
      departmentMap.get(departmentId) || "";

    const normalizedRole = requestingRole.toLowerCase();
    const normalizedDepartment = requestingDepartment.toLowerCase();

    // Determine permissions from current worksheet records.
    const isAdministrator =
      normalizedRole === "administrator";

    const isDirector =
      normalizedRole === "director" ||
      normalize(requestingEmployee.Position).toLowerCase() === "director";

    const isExecutiveOffice =
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      normalizedDepartment === "executive office";

    const isHumanResources =
      departmentId === HR_DEPARTMENT_ID ||
      normalizedDepartment === "human resources";

    const canViewOrganizationProjects =
      isAdministrator ||
      isDirector ||
      isExecutiveOffice;

    const canViewOrganizationStats =
      canViewOrganizationProjects;

    const canViewManagementMetrics =
      isAdministrator ||
      isDirector ||
      isExecutiveOffice ||
      isHumanResources;

    // Only use employee IDs that identify exactly one worksheet record.
    const employeeIdCounts = new Map();
    for (const employee of employees) {
      const id = normalize(employee.EmployeeID);
      if (!id) continue;
      employeeIdCounts.set(id, (employeeIdCounts.get(id) || 0) + 1);
    }

    const unambiguousEmployees = employees.filter((employee) => {
      const id = normalize(employee.EmployeeID);
      return id && employeeIdCounts.get(id) === 1;
    });

    // Build employee lookup information without silently overwriting duplicate IDs.
    const employeeMap = new Map(
      unambiguousEmployees.map((employee) => [
        normalize(employee.EmployeeID),
        {
          employeeId: normalize(employee.EmployeeID),
          username: normalize(employee.Username),
          fullName: [
            normalize(employee.FirstName),
            normalize(employee.LastName),
          ]
            .filter(Boolean)
            .join(" "),
          departmentId: normalize(employee.DepartmentID),
          accountStatus: normalize(employee.AccountStatus),
        },
      ])
    );

    const activeEmployees = unambiguousEmployees.filter((employee) =>
      isActive(employee.AccountStatus)
    );

    const departmentIdCounts = new Map();
    for (const department of departments) {
      const id = normalize(department.DepartmentID);
      if (!id) continue;
      departmentIdCounts.set(id, (departmentIdCounts.get(id) || 0) + 1);
    }

    const departmentNames = departments
      .filter((department) => {
        const id = normalize(department.DepartmentID);
        return id && departmentIdCounts.get(id) === 1;
      })
      .map((department) => normalize(department.DepartmentName))
      .filter(Boolean);

    // Build project assignment relationships.
    const assignmentsByProject = new Map();
    const assignedProjectIds = new Set();

    assignments.forEach((assignment) => {
      const projectId = normalize(assignment.ProjectID);
      const assignedEmployeeId = normalize(assignment.EmployeeID);

      if (!projectId || !assignedEmployeeId) return;

      if (!assignmentsByProject.has(projectId)) {
        assignmentsByProject.set(projectId, []);
      }

      assignmentsByProject.get(projectId).push(assignedEmployeeId);

      if (assignedEmployeeId === employeeId) {
        assignedProjectIds.add(projectId);
      }
    });

    // Staff see only their assigned projects.
    // Authorized management sees organization-wide projects.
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

        const assignedEmployeeIds =
          assignmentsByProject.get(projectId) || [];

        const assignedEmployees = canViewOrganizationProjects
          ? assignedEmployeeIds
              .map((id) => employeeMap.get(id))
              .filter(Boolean)
          : [
              {
                employeeId,
                username: normalize(requestingEmployee.Username),
                fullName: [
                  normalize(requestingEmployee.FirstName),
                  normalize(requestingEmployee.LastName),
                ]
                  .filter(Boolean)
                  .join(" "),
                departmentId,
              },
            ];

        return {
          projectId,
          projectName: normalize(project.ProjectName),
          description: normalize(project.Description),
          status: normalize(project.Status),
          startDate: normalize(project.StartDate),
          targetDate: normalize(project.TargetDate),
          assignedEmployees,
        };
      });

    // Build the requesting employee's own general requests.
    const personalRequests = requests
      .filter(
        (request) =>
          normalize(request.EmployeeID) === employeeId
      )
      .map((request) => ({
        requestId: normalize(request.RequestID),
        requestType: normalize(request.RequestType),
        subject: normalize(request.Subject),
        description: normalize(request.Description),
        status: normalize(request.Status),
        submittedAt: normalize(request.SubmittedAt),
        reviewedAt: normalize(request.ReviewedAt),
        reviewNotes: normalize(request.ReviewNotes),
      }));

    // Include the existing PasswordResetRequests worksheet.
    const personalPasswordResetRequests = passwordResetRequests
      .filter(
        (request) =>
          normalize(request.EmployeeID) === employeeId
      )
      .map((request) => ({
        requestId: normalize(request.RequestID),
        requestType: "Password Reset",
        subject: "Password reset request",
        description: normalize(request.Reason),
        status: normalize(request.RequestStatus),
        submittedAt: normalize(request.SubmittedAt),
        reviewedAt: normalize(request.ReviewedAt),
        reviewNotes: normalize(request.Resolution),
      }));

    const personalRequestHistory = sortByDateDescending([
      ...personalRequests,
      ...personalPasswordResetRequests,
    ]);

    // Calculate management statistics only when authorized.
    const stats = {};

    if (canViewManagementMetrics) {
      stats.totalStaff = activeEmployees.length;

      stats.pendingApplications = applications.filter(
        (application) => isPending(application.Status)
      ).length;

      stats.pendingRequests =
        requests.filter((request) =>
          isPending(request.Status)
        ).length +
        passwordResetRequests.filter((request) =>
          isPending(request.RequestStatus)
        ).length;
    }

    if (canViewOrganizationStats) {
      stats.totalDepartments = departmentNames.length;

      stats.activeProjects = projects.filter((project) =>
        isActiveProject(project.Status)
      ).length;
    }

    // Build department project counts for organization-wide viewers.
    const departmentProjectCounts = [];

    if (canViewOrganizationProjects) {
      const departmentProjects = new Map();

      assignments.forEach((assignment) => {
        const assignedEmployee = employeeMap.get(
          normalize(assignment.EmployeeID)
        );

        if (!assignedEmployee) return;

        if (!isActive(assignedEmployee.accountStatus)) {
          return;
        }

        const assignedDepartmentId =
          assignedEmployee.departmentId;

        const assignedDepartmentName =
          departmentMap.get(assignedDepartmentId) ||
          "Unassigned";

        const projectId = normalize(assignment.ProjectID);

        if (!departmentProjects.has(assignedDepartmentId)) {
          departmentProjects.set(assignedDepartmentId, {
            departmentId: assignedDepartmentId,
            department: assignedDepartmentName,
            projectIds: new Set(),
          });
        }

        departmentProjects
          .get(assignedDepartmentId)
          .projectIds.add(projectId);
      });

      departmentProjects.forEach((department) => {
        departmentProjectCounts.push({
          departmentId: department.departmentId,
          department: department.department,
          projectCount: department.projectIds.size,
        });
      });
    }

    return jsonResponse(200, {
      success: true,

      employee: {
        employeeId,
        username: normalize(requestingEmployee.Username),
        fullName: [
          normalize(requestingEmployee.FirstName),
          normalize(requestingEmployee.LastName),
        ]
          .filter(Boolean)
          .join(" "),
        role: requestingRole,
        department: requestingDepartment || "Unassigned",
      },

      permissions: {
        isAdministrator,
        isDirector,
        isExecutiveOffice,
        isHumanResources,
        canViewOrganizationProjects,
        canViewOrganizationStats,
        canViewManagementMetrics,
        canSubmitRequests: true,
      },

      stats,

      projects: visibleProjects,

      requests: personalRequestHistory,

      departmentProjectCounts,
    });
  } catch (error) {
    console.error("Get dashboard error:", error);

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
      error: "Unable to retrieve Dashboard information.",
    });
  }
};
