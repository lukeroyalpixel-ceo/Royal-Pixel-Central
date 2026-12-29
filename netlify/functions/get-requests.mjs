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
      success: false,
      error: "Method not allowed.",
    });
  }

  try {
    // Authenticate the employee.
    const authorization =
      event.headers?.authorization ||
      event.headers?.Authorization ||
      "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return jsonResponse(401, {
        success: false,
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);

    // Retrieve the records required for authorization and display.
    const [
      employeeRows,
      departmentRows,
      roleRows,
      requestRows,
    ] = await Promise.all([
      getSheetRows("'Employees'!A1:O"),
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
      getSheetRows("'Requests'!A1:J"),
    ]);

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);
    const requests = rowsToObjects(requestRows);

    // Identify the authenticated employee.
    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return jsonResponse(403, {
        success: false,
        error: "Your account could not be matched to an employee record.",
      });
    }

    const employee = matchingEmployees[0];

    if (!isActive(employee.AccountStatus)) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee account is not active.",
      });
    }

    const employeeId = normalize(employee.EmployeeID);
    const employeeIdMatches = employees.filter(
      (item) => normalize(item.EmployeeID) === employeeId
    );

    if (!employeeId || employeeIdMatches.length !== 1) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee ID could not be uniquely verified.",
      });
    }
    const departmentId = normalize(employee.DepartmentID);
    const roleId = normalize(employee.RoleID);

    // Resolve the employee's role and department without accepting duplicates.
    const departmentMatches = departments.filter(
      (item) => normalize(item.DepartmentID) === departmentId
    );
    const roleMatches = roles.filter(
      (item) => normalize(item.RoleID) === roleId
    );

    if (departmentMatches.length !== 1 || roleMatches.length !== 1) {
      return jsonResponse(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const roleName = normalize(roleMatches[0].RoleName);
    const departmentName = normalize(departmentMatches[0].DepartmentName);

    const normalizedRole = roleName.toLowerCase();
    const normalizedDepartment = departmentName.toLowerCase();

    // Determine organization-wide request permissions.
    const isAdministrator = normalizedRole === "administrator";
    const isDirector =
      normalizedRole === "director" ||
      normalize(employee.Position).toLowerCase() === "director";

    const isExecutiveOffice =
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      normalizedDepartment === "executive office";

    const isHumanResources =
      departmentId === HR_DEPARTMENT_ID ||
      normalizedDepartment === "human resources";

    const canManageRequests =
      isAdministrator ||
      isDirector ||
      isExecutiveOffice ||
      isHumanResources;

    // Build an employee lookup only from unique employee IDs.
    const employeeIdCounts = new Map();
    for (const item of employees) {
      const id = normalize(item.EmployeeID);
      if (!id) continue;
      employeeIdCounts.set(id, (employeeIdCounts.get(id) || 0) + 1);
    }

    const employeeMap = new Map(
      employees
        .filter((item) => {
          const id = normalize(item.EmployeeID);
          return id && employeeIdCounts.get(id) === 1;
        })
        .map((item) => {
          const id = normalize(item.EmployeeID);

          return [
            id,
            {
              employeeId: id,
              username: normalize(item.Username),
              fullName: [
                normalize(item.FirstName),
                normalize(item.LastName),
              ].filter(Boolean).join(" "),
              departmentId: normalize(item.DepartmentID),
            },
          ];
        })
    );

    // Employees see only their own requests.
    // Authorized management sees all organization requests.
    const visibleRequests = requests
      .filter((request) => {
        if (!normalize(request.RequestID)) return false;

        if (canManageRequests) return true;

        return normalize(request.EmployeeID) === employeeId;
      })
      .map((request) => {
        const requestEmployeeId = normalize(request.EmployeeID);
        const requestEmployee = employeeMap.get(requestEmployeeId);

        const requestDepartmentMatches = departments.filter(
          (item) =>
            normalize(item.DepartmentID) ===
            requestEmployee?.departmentId
        );
        const requestDepartment =
          requestDepartmentMatches.length === 1
            ? requestDepartmentMatches[0]
            : null;

        return {
          requestId: normalize(request.RequestID),
          employeeId: requestEmployeeId,
          employeeName: requestEmployee?.fullName || "Unknown Employee",
          username: requestEmployee?.username || "",
          department: normalize(requestDepartment?.DepartmentName) || "Unassigned",
          requestType: normalize(request.RequestType),
          subject: normalize(request.Subject),
          description: normalize(request.Description),
          status: normalize(request.Status),
          submittedAt: normalize(request.SubmittedAt),
          reviewedAt: normalize(request.ReviewedAt),
          reviewedBy: normalize(request.ReviewedBy),
          reviewNotes: normalize(request.ReviewNotes),
        };
      })
      .sort((a, b) => {
        const dateA = new Date(a.submittedAt || 0).getTime() || 0;
        const dateB = new Date(b.submittedAt || 0).getTime() || 0;

        return dateB - dateA;
      });

    return jsonResponse(200, {
      success: true,
      canManageRequests,
      requests: visibleRequests,
    });
  } catch (error) {
    console.error("Get requests error:", error);

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return jsonResponse(401, {
        success: false,
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      success: false,
      error: "Unable to retrieve requests.",
    });
  }
};
