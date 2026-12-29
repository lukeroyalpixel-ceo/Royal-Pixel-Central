
import { randomUUID } from "node:crypto";
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  appendSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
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

  if (event.httpMethod !== "POST") {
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

    // Parse the assignment request.
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, {
        error: "Invalid request body.",
      });
    }

    const projectId = normalize(body.projectId);
    const employeeId = normalize(body.employeeId);

    if (!projectId || !employeeId) {
      return jsonResponse(400, {
        error: "Project ID and employee ID are required.",
      });
    }

    // Load employee, department, role, project, and assignment data.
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

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);
    const projects = rowsToObjects(projectRows);
    const assignments = rowsToObjects(assignmentRows);

    // Identify the requesting employee.
    const matchingRequesters = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingRequesters.length !== 1) {
      return jsonResponse(403, {
        error: "Your account could not be uniquely matched to an employee record.",
      });
    }

    const requester = matchingRequesters[0];

    if (!isActive(requester.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    // Verify project management permissions.
    const requesterRoleMatches = roles.filter(
      (role) => normalize(role.RoleID) === normalize(requester.RoleID)
    );
    const requesterDepartmentMatches = departments.filter(
      (department) =>
        normalize(department.DepartmentID) === normalize(requester.DepartmentID)
    );

    if (
      requesterRoleMatches.length !== 1 ||
      requesterDepartmentMatches.length !== 1
    ) {
      return jsonResponse(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const requesterRole = requesterRoleMatches[0];
    const requesterDepartment = requesterDepartmentMatches[0];

    const roleName = normalize(
      requesterRole?.RoleName
    ).toLowerCase();

    const departmentId = normalize(requester.DepartmentID);
    const departmentName = normalize(
      requesterDepartment?.DepartmentName
    ).toLowerCase();

    const isDirector =
      roleName === "director" ||
      normalize(requester.Position).toLowerCase() === "director";

    const canManageProjects =
      roleName === "administrator" ||
      isDirector ||
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      departmentName === "executive office";

    if (!canManageProjects) {
      return jsonResponse(403, {
        error: "You do not have permission to assign employees to projects.",
      });
    }

    // Verify that the project exists.
    const matchingProjects = projects.filter(
      (project) =>
        normalize(project.ProjectID) === projectId
    );

    if (matchingProjects.length === 0) {
      return jsonResponse(404, {
        error: "The requested project could not be found.",
      });
    }

    if (matchingProjects.length > 1) {
      return jsonResponse(409, {
        error: "Duplicate project IDs were found.",
      });
    }

    // Verify that the employee exists and is active.
    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.EmployeeID) === employeeId
    );

    if (matchingEmployees.length === 0) {
      return jsonResponse(404, {
        error: "The requested employee could not be found.",
      });
    }

    if (matchingEmployees.length > 1) {
      return jsonResponse(409, {
        error: "Duplicate employee IDs were found.",
      });
    }

    const assignedEmployee = matchingEmployees[0];

    if (!isActive(assignedEmployee.AccountStatus)) {
      return jsonResponse(400, {
        error: "Only active employees can be assigned to projects.",
      });
    }

    // Prevent duplicate assignments.
    const existingAssignment = assignments.find(
      (assignment) =>
        normalize(assignment.ProjectID) === projectId &&
        normalize(assignment.EmployeeID) === employeeId
    );

    if (existingAssignment) {
      return jsonResponse(409, {
        error: "This employee is already assigned to the project.",
      });
    }

    // Create the assignment.
    const assignmentId = `ASG-${randomUUID()}`;
    const assignedAt = new Date().toISOString();
    const assignedBy = normalize(requester.EmployeeID);

    try {
      await appendSheetRow(
        "'ProjectAssignments'!A:E",
        [
          assignmentId,
          projectId,
          employeeId,
          assignedAt,
          assignedBy,
        ]
      );
    } catch (sheetError) {
      // A timeout can occur after Google Sheets has appended the assignment.
      // Check the generated ID so the client is not told to retry a saved one.
      try {
        const assignmentIdRows = await getSheetRows(
          "'ProjectAssignments'!A:A"
        );
        const assignmentWasSaved = assignmentIdRows
          .slice(1)
          .some((row) => normalize(row[0]) === assignmentId);

        if (assignmentWasSaved) {
          console.warn(
            "Project assignment was saved despite the spreadsheet request error; continuing:",
            assignmentId
          );
        } else {
          throw sheetError;
        }
      } catch (verificationError) {
        if (verificationError === sheetError) {
          throw sheetError;
        }

        console.error(
          "Unable to verify project assignment save outcome:",
          verificationError
        );
        throw sheetError;
      }
    }

    return jsonResponse(201, {
      success: true,
      message: "Employee assigned to project successfully.",
      assignment: {
        assignmentId,
        projectId,
        employeeId,
        employeeName: normalize(assignedEmployee.FullName),
        assignedAt,
        assignedBy,
      },
    });
  } catch (error) {
    console.error("Assign project error:", error);

    if (isAuthenticationError(error)) {
      return jsonResponse(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to assign the employee to the project.",
    });
  }
};
