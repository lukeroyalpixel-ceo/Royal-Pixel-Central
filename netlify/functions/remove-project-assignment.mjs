
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  sheets,
  spreadsheetId,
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

    // Parse the removal request.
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

    // Load the records needed for authorization and validation.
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
        error: "You do not have permission to remove project assignments.",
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

    // Verify that the employee exists.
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

    // Find the exact assignment row.
    const matchingAssignments = assignments
      .map((assignment, index) => ({
        assignment,
        rowIndex: index + 1,
      }))
      .filter(
        (item) =>
          normalize(item.assignment.ProjectID) === projectId &&
          normalize(item.assignment.EmployeeID) === employeeId
      );

    if (matchingAssignments.length === 0) {
      return jsonResponse(404, {
        error: "This employee is not assigned to the project.",
      });
    }

    if (matchingAssignments.length > 1) {
      return jsonResponse(409, {
        error: "Duplicate assignment records were found. Resolve them before removing this assignment.",
      });
    }

    const { assignment, rowIndex } = matchingAssignments[0];

    // Find the ProjectAssignments worksheet.
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "sheets.properties",
    });

    const assignmentSheet = spreadsheet.data.sheets?.find(
      (sheet) =>
        sheet.properties?.title === "ProjectAssignments"
    );

    if (assignmentSheet?.properties?.sheetId === undefined) {
      return jsonResponse(500, {
        error: "The ProjectAssignments worksheet could not be located.",
      });
    }

    // Delete only the matching assignment row.
    const assignmentId = normalize(assignment.AssignmentID);

    try {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              deleteDimension: {
                range: {
                  sheetId: assignmentSheet.properties.sheetId,
                  dimension: "ROWS",
                  startIndex: rowIndex,
                  endIndex: rowIndex + 1,
                },
              },
            },
          ],
        },
      });
    } catch (deleteError) {
      // A timeout may occur after the row deletion has committed.
      // Verify the unique assignment ID before reporting a failure.
      try {
        const latestAssignmentRows = await getSheetRows(
          "'ProjectAssignments'!A1:E"
        );
        const assignmentStillExists = latestAssignmentRows
          .slice(1)
          .some((row) => normalize(row[0]) === assignmentId);

        if (assignmentStillExists) {
          throw deleteError;
        }

        console.warn(
          "Project assignment was removed despite the spreadsheet request error; continuing:",
          assignmentId
        );
      } catch (verificationError) {
        if (verificationError === deleteError) {
          throw deleteError;
        }

        console.error(
          "Unable to verify project assignment removal:",
          verificationError
        );
        throw deleteError;
      }
    }

    return jsonResponse(200, {
      success: true,
      message: "Employee removed from the project successfully.",
      removedAssignment: {
        assignmentId: normalize(assignment.AssignmentID),
        projectId,
        employeeId,
      },
    });
  } catch (error) {
    console.error("Remove project assignment error:", error);

    if (isAuthenticationError(error)) {
      return jsonResponse(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to remove the project assignment.",
    });
  }
};
