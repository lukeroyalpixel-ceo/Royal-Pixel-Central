import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  updateSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";
const HR_DEPARTMENT_ID = "Human_Resources";

const ALLOWED_STATUSES = [
  "Pending",
  "Under Review",
  "Additional Information Requested",
  "Approved",
  "Denied",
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

    // Parse the request body.
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, {
        success: false,
        error: "Invalid request body.",
      });
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonResponse(400, {
        success: false,
        error: "Request data must be a valid object.",
      });
    }

    const requestId = normalize(body.requestId);
    const status = normalize(body.status);
    const reviewNotes = normalize(body.reviewNotes);

    if (!requestId) {
      return jsonResponse(400, {
        success: false,
        error: "A request ID is required.",
      });
    }

    if (!ALLOWED_STATUSES.includes(status)) {
      return jsonResponse(400, {
        success: false,
        error: "Please select a valid request status.",
      });
    }

    if (reviewNotes.length > 5000) {
      return jsonResponse(400, {
        success: false,
        error: "Review notes cannot exceed 5,000 characters.",
      });
    }

    // Retrieve authorization and request records.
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

    if (!isActive(employee.AccountStatus)) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee account is not active.",
      });
    }

    // Resolve the employee's role and department.
    const departmentId = normalize(employee.DepartmentID);
    const roleId = normalize(employee.RoleID);

    const matchingDepartments = departments.filter(
      (item) =>
        normalize(item.DepartmentID) === departmentId
    );

    const matchingRoles = roles.filter(
      (item) => normalize(item.RoleID) === roleId
    );

    if (
      matchingDepartments.length !== 1 ||
      matchingRoles.length !== 1
    ) {
      return jsonResponse(409, {
        success: false,
        error: "Your employee role or department could not be verified.",
      });
    }

    const department = matchingDepartments[0];
    const role = matchingRoles[0];

    const normalizedRole = normalize(role.RoleName).toLowerCase();
    const normalizedDepartment = normalize(
      department.DepartmentName
    ).toLowerCase();

    // Only authorized management may review requests.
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

    if (!canManageRequests) {
      return jsonResponse(403, {
        success: false,
        error: "You do not have permission to manage employee requests.",
      });
    }

    // Locate the requested record in the worksheet.
    const requestHeaders = requestRows[0] || [];
    const requestIdColumn = requestHeaders.findIndex(
      (header) => normalize(header) === "RequestID"
    );

    if (requestIdColumn === -1) {
      return jsonResponse(500, {
        success: false,
        error: "The Requests worksheet is missing its RequestID column.",
      });
    }

    const matchingRows = [];

    for (let index = 1; index < requestRows.length; index++) {
      if (normalize(requestRows[index][requestIdColumn]) === requestId) {
        matchingRows.push(index);
      }
    }

    if (matchingRows.length === 0) {
      return jsonResponse(404, {
        success: false,
        error: "The requested employee record could not be found.",
      });
    }

    if (matchingRows.length > 1) {
      return jsonResponse(409, {
        success: false,
        error: "Duplicate request IDs were found. No changes were made.",
      });
    }

    const sheetRowNumber = matchingRows[0] + 1;
    const existingRow = requestRows[matchingRows[0]] || [];

    // Preserve the original submission information.
    const existingRequest = {};

    requestHeaders.forEach((header, index) => {
      existingRequest[normalize(header)] = existingRow[index] ?? "";
    });

    const reviewedAt = new Date().toISOString();

    const reviewedBy =
      normalize(employee.Username) ||
      [
        normalize(employee.FirstName),
        normalize(employee.LastName),
      ].filter(Boolean).join(" ");

    if (!reviewedBy) {
      return jsonResponse(400, {
        success: false,
        error: "Your employee record is missing a reviewer name.",
      });
    }

    // Write the updated request using the A:J worksheet structure.
    const updatedValues = [
      normalize(existingRequest.RequestID),
      normalize(existingRequest.EmployeeID),
      normalize(existingRequest.RequestType),
      normalize(existingRequest.Subject),
      normalize(existingRequest.Description),
      status,
      normalize(existingRequest.SubmittedAt),
      reviewedAt,
      reviewedBy,
      reviewNotes,
    ];

    try {
      await updateSheetRow(
        `'Requests'!A${sheetRowNumber}:J${sheetRowNumber}`,
        [updatedValues]
      );
    } catch (sheetError) {
      try {
        const latestRows = await getSheetRows("'Requests'!A1:J");
        const matchingRows = latestRows.slice(1).filter(
          (row) => normalize(row[0]) === requestId
        );
        const updateWasSaved = matchingRows.length === 1 && updatedValues.every(
          (value, index) => normalize(matchingRows[0][index]) === normalize(value)
        );
        if (!updateWasSaved) throw sheetError;
        console.warn("Request review was saved despite the spreadsheet request error; continuing:", requestId);
      } catch (verificationError) {
        if (verificationError === sheetError) throw sheetError;
        console.error("Unable to verify request update outcome:", verificationError);
        throw sheetError;
      }
    }

    return jsonResponse(200, {
      success: true,
      message: "Employee request updated successfully.",
      request: {
        requestId,
        status,
        reviewedAt,
        reviewedBy,
        reviewNotes,
      },
    });
  } catch (error) {
    console.error("Update request error:", error);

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
      error: "Unable to update the employee request.",
    });
  }
};
