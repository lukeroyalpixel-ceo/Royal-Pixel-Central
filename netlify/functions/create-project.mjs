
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

    // Parse and validate the submitted project information.
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, {
        error: "Invalid request body.",
      });
    }

    const projectName = normalize(body.projectName);
    const description = normalize(body.description);
    const status = normalize(body.status) || "Planning";
    const startDate = normalize(body.startDate);
    const targetDate = normalize(body.targetDate);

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

    const allowedStatuses = [
      "Planning",
      "In Development",
      "Testing",
      "On Hold",
      "Released",
      "Completed",
      "Cancelled",
    ];

    if (!allowedStatuses.includes(status)) {
      return jsonResponse(400, {
        error: "Invalid project status.",
      });
    }

    if (!isValidDate(startDate) || !isValidDate(targetDate)) {
      return jsonResponse(400, {
        error: "Dates must use the YYYY-MM-DD format.",
      });
    }

    if (startDate && targetDate && targetDate < startDate) {
      return jsonResponse(400, {
        error: "Target date cannot be earlier than the start date.",
      });
    }

    // Retrieve current employee, department, and role information.
    const [employeeRows, departmentRows, roleRows] =
      await Promise.all([
        getSheetRows("'Employees'!A1:O"),
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
      ]);

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    // Identify the authenticated employee.
    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return jsonResponse(403, {
        error: "Your account could not be uniquely matched to an employee record.",
      });
    }

    const employee = matchingEmployees[0];

    if (!isActive(employee.AccountStatus)) {
      return jsonResponse(403, {
        error: "Your employee account is not active.",
      });
    }

    const roleMatches = roles.filter(
      (item) => normalize(item.RoleID) === normalize(employee.RoleID)
    );
    const departmentMatches = departments.filter(
      (item) =>
        normalize(item.DepartmentID) === normalize(employee.DepartmentID)
    );

    if (roleMatches.length !== 1 || departmentMatches.length !== 1) {
      return jsonResponse(403, {
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const role = roleMatches[0];
    const department = departmentMatches[0];

    const roleName = normalize(role?.RoleName).toLowerCase();
    const departmentId = normalize(employee.DepartmentID);
    const departmentName = normalize(
      department?.DepartmentName
    ).toLowerCase();

    const isAdministrator = roleName === "administrator";
    const isDirector =
      roleName === "director" ||
      normalize(employee.Position).toLowerCase() === "director";

    const isExecutiveOffice =
      departmentId === EXECUTIVE_DEPARTMENT_ID ||
      departmentName === "executive office";

    const canManageProjects =
      isAdministrator || isDirector || isExecutiveOffice;

    if (!canManageProjects) {
      return jsonResponse(403, {
        error: "You do not have permission to create projects.",
      });
    }

    // Generate the project record.
    const projectId = `PRJ-${randomUUID()}`;
    const timestamp = new Date().toISOString();

    try {
      await appendSheetRow("'Projects'!A:H", [
        projectId,
        projectName,
        description,
        status,
        startDate,
        targetDate,
        timestamp,
        timestamp,
      ]);
    } catch (sheetError) {
      // Sheets may save the project even when the request times out.
      // Verify its generated ID before reporting a failed creation.
      try {
        const projectIdRows = await getSheetRows("'Projects'!A:A");
        const projectWasSaved = projectIdRows
          .slice(1)
          .some((row) => normalize(row[0]) === projectId);

        if (projectWasSaved) {
          console.warn(
            "Project row was saved despite the spreadsheet request error; continuing:",
            projectId
          );
        } else {
          throw sheetError;
        }
      } catch (verificationError) {
        if (verificationError === sheetError) {
          throw sheetError;
        }

        console.error(
          "Unable to verify project spreadsheet save outcome:",
          verificationError
        );
        throw sheetError;
      }
    }

    return jsonResponse(201, {
      success: true,
      message: "Project created successfully.",
      project: {
        projectId,
        projectName,
        description,
        status,
        startDate,
        targetDate,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    });
  } catch (error) {
    console.error("Create project error:", error);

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
      error: "Unable to create the project.",
    });
  }
};
