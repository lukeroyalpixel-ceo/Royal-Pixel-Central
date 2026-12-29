
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  updateSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "PUT, OPTIONS",
  "Content-Type": "application/json",
};

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";

const ALLOWED_STATUSES = [
  "Planning",
  "In Development",
  "Testing",
  "On Hold",
  "Released",
  "Completed",
  "Cancelled",
];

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

function isValidDate(value) {
  if (!value) return true;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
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

  if (event.httpMethod !== "PUT") {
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

    // Parse the submitted information.
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, {
        error: "Invalid request body.",
      });
    }

    const projectId = normalize(body.projectId);

    if (!projectId) {
      return jsonResponse(400, {
        error: "Project ID is required.",
      });
    }

    // Verify the employee's current permissions.
    const [employeeRows, departmentRows, roleRows] =
      await Promise.all([
        getSheetRows("'Employees'!A1:O"),
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
      ]);

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return jsonResponse(403, {
        error: "Your account could not be uniquely matched to an employee record.",
      });
    }

    const requestingEmployee = matchingEmployees[0];

    if (!isActive(requestingEmployee.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    const roleMatches = roles.filter(
      (item) => normalize(item.RoleID) === normalize(requestingEmployee.RoleID)
    );
    const departmentMatches = departments.filter(
      (item) =>
        normalize(item.DepartmentID) === normalize(requestingEmployee.DepartmentID)
    );

    if (roleMatches.length !== 1 || departmentMatches.length !== 1) {
      return jsonResponse(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const role = roleMatches[0];
    const department = departmentMatches[0];

    const roleName = normalize(role?.RoleName).toLowerCase();
    const departmentId = normalize(requestingEmployee.DepartmentID);
    const departmentName = normalize(
      department?.DepartmentName
    ).toLowerCase();

    const isDirector =
      roleName === "director" ||
      normalize(requestingEmployee.Position).toLowerCase() === "director";

    const canManageProjects =
      roleName === "administrator" ||
      isDirector ||
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      departmentName === "executive office";

    if (!canManageProjects) {
      return jsonResponse(403, {
        error: "You do not have permission to edit projects.",
      });
    }

    // Retrieve the current project records.
    const projectRows = await getSheetRows("'Projects'!A1:H");

    if (!projectRows.length) {
      return jsonResponse(500, {
        error: "Project worksheet headers could not be loaded.",
      });
    }

    const projects = rowsToObjects(projectRows);

    const matchingProjects = projects
      .map((project, index) => ({
        project,
        rowNumber: index + 2,
      }))
      .filter(
        (item) =>
          normalize(item.project.ProjectID) === projectId
      );

    if (matchingProjects.length === 0) {
      return jsonResponse(404, {
        error: "The requested project could not be found.",
      });
    }

    if (matchingProjects.length > 1) {
      return jsonResponse(409, {
        error: "Duplicate project IDs were found. Please resolve the duplicate records.",
      });
    }

    const { project: existingProject, rowNumber } =
      matchingProjects[0];

    // Validate updated information.
    const projectName =
      body.projectName === undefined
        ? normalize(existingProject.ProjectName)
        : normalize(body.projectName);

    const description =
      body.description === undefined
        ? normalize(existingProject.Description)
        : normalize(body.description);

    const status =
      body.status === undefined
        ? normalize(existingProject.Status)
        : normalize(body.status);

    const startDate =
      body.startDate === undefined
        ? normalize(existingProject.StartDate)
        : normalize(body.startDate);

    const targetDate =
      body.targetDate === undefined
        ? normalize(existingProject.TargetDate)
        : normalize(body.targetDate);

    if (!projectName) {
      return jsonResponse(400, {
        error: "Project name is required.",
      });
    }

    if (projectName.length > 150) {
      return jsonResponse(400, {
        error: "Project name cannot exceed 150 characters.",
      });
    }

    if (description.length > 5000) {
      return jsonResponse(400, {
        error: "Project description cannot exceed 5,000 characters.",
      });
    }

    if (!ALLOWED_STATUSES.includes(status)) {
      return jsonResponse(400, {
        error: "Invalid project status.",
      });
    }

    if (!isValidDate(startDate) || !isValidDate(targetDate)) {
      return jsonResponse(400, {
        error: "Dates must use the YYYY-MM-DD format.",
      });
    }


    const updatedAt = new Date().toISOString();

    // Update the existing worksheet row.
    // Google Sheets requires a two-dimensional values array.
    const updatedProjectRow = [
      projectId,
      projectName,
      description,
      status,
      startDate,
      targetDate,
      normalize(existingProject.CreatedAt),
      updatedAt,
    ];

    try {
      await updateSheetRow(
        `'Projects'!A${rowNumber}:H${rowNumber}`,
        [updatedProjectRow]
      );
    } catch (sheetError) {
      try {
        const latestRows = await getSheetRows("'Projects'!A1:H");
        const matchingRows = latestRows.slice(1).filter(
          (row) => normalize(row[0]) === projectId
        );
        const updateWasSaved =
          matchingRows.length === 1 &&
          updatedProjectRow.every(
            (value, index) => normalize(matchingRows[0][index]) === normalize(value)
          );
        if (!updateWasSaved) throw sheetError;
        console.warn("Project update was saved despite the spreadsheet request error; continuing:", projectId);
      } catch (verificationError) {
        if (verificationError === sheetError) throw sheetError;
        console.error("Unable to verify project update outcome:", verificationError);
        throw sheetError;
      }
    }

    return jsonResponse(200, {
      success: true,
      message: "Project updated successfully.",
      project: {
        projectId,
        projectName,
        description,
        status,
        startDate,
        targetDate,
        createdAt: normalize(existingProject.CreatedAt),
        updatedAt,
      },
    });
  } catch (error) {
    console.error("Update project error:", error);

    if (isAuthenticationError(error)) {
      return jsonResponse(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to update the project.",
    });
  }
};
