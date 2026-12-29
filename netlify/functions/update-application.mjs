
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  updateSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
};

const ALLOWED_STATUSES = [
  "Pending",
  "Review Requested",
  "Approved",
  "Denied",
];

const ALLOWED_INTERVIEW_STAGES = [
  "Application Received",
  "Initial Review",
  "Interview Scheduled",
  "First Interview",
  "Second Interview",
  "Final Review & Decision",
];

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

function getRequestValue(requestData, field, existingValue) {
  if (Object.prototype.hasOwnProperty.call(requestData, field)) {
    return normalize(requestData[field]);
  }

  return normalize(existingValue);
}

function rowsToObjects(rows) {
  if (!Array.isArray(rows) || rows.length < 2) {
    return [];
  }

  const columnHeaders = rows[0].map((header) =>
    normalize(header)
  );

  return rows.slice(1).map((row) => {
    const record = {};

    columnHeaders.forEach((header, index) => {
      if (header) {
        record[header] = row[index] ?? "";
      }
    });

    return record;
  });
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers,
      body: "",
    };
  }

  if (event.httpMethod !== "POST") {
    return response(405, {
      success: false,
      error: "Method not allowed.",
    });
  }

  try {
    const authorization =
      event.headers.authorization ||
      event.headers.Authorization ||
      "";

    if (!authorization.startsWith("Bearer ")) {
      return response(401, {
        success: false,
        error: "Authentication required.",
      });
    }

    let decodedToken;

    try {
      decodedToken = await adminAuth.verifyIdToken(
        authorization.slice(7),
        true
      );
    } catch {
      return response(401, {
        success: false,
        error: "Invalid or expired authentication session.",
      });
    }

    let requestData;

    try {
      requestData = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        success: false,
        error: "Invalid request data.",
      });
    }

    if (!requestData || typeof requestData !== "object" || Array.isArray(requestData)) {
      return response(400, {
        success: false,
        error: "Invalid request data.",
      });
    }

    const applicationId = normalize(
      requestData.applicationId
    );

    const status = normalize(requestData.status);

    if (!applicationId || applicationId.length > 100) {
      return response(400, {
        success: false,
        error: "A valid application ID is required.",
      });
    }

    if (!ALLOWED_STATUSES.includes(status)) {
      return response(400, {
        success: false,
        error:
          "Status must be Pending, Review Requested, Approved, or Denied.",
      });
    }

    const [
      employeeRows,
      departmentRows,
      roleRows,
      applicationRows,
    ] = await Promise.all([
      getSheetRows("'Employees'!A1:N"),
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
      getSheetRows("'Applications'!A1:N"),
    ]);

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    const matchingEmployees = employees.filter(
      (employee) =>
        normalize(employee.FirebaseUID) === decodedToken.uid
    );

    if (matchingEmployees.length !== 1) {
      return response(403, {
        success: false,
        error: "Your employee account could not be verified.",
      });
    }

    const employee = matchingEmployees[0];

    const employeeId = normalize(employee.EmployeeID);
    const employeeIdMatches = employees.filter(
      (item) => normalize(item.EmployeeID) === employeeId
    );

    if (!employeeId || employeeIdMatches.length !== 1) {
      return response(403, {
        success: false,
        error: "Your employee ID could not be uniquely verified.",
      });
    }

    if (
      normalize(employee.AccountStatus).toLowerCase() !== "active"
    ) {
      return response(403, {
        success: false,
        error: "Your employee account is not active.",
      });
    }

    const matchingRoles = roles.filter(
      (role) =>
        normalize(role.RoleID) === normalize(employee.RoleID)
    );

    const matchingDepartments = departments.filter(
      (department) =>
        normalize(department.DepartmentID) ===
        normalize(employee.DepartmentID)
    );

    if (
      matchingRoles.length !== 1 ||
      matchingDepartments.length !== 1
    ) {
      return response(409, {
        success: false,
        error: "Your employee role or department could not be verified.",
      });
    }

    const employeeRole = matchingRoles[0];
    const employeeDepartment = matchingDepartments[0];

    const roleName = normalize(employeeRole.RoleName);
    const departmentName = normalize(
      employeeDepartment.DepartmentName
    );
    const position = normalize(employee.Position);

    const isAdministrator =
      roleName === "Administrator";

    const isDirector =
      roleName.toLowerCase() === "director" ||
      position.toLowerCase() === "director";

    const isExecutiveOffice =
      departmentName === "Executive Office";

    const isHumanResources =
      departmentName === "Human Resources";

    const canReviewApplications =
      isAdministrator ||
      isDirector ||
      isExecutiveOffice ||
      isHumanResources;

    if (!canReviewApplications) {
      return response(403, {
        success: false,
        error: "You do not have permission to update applications.",
      });
    }

    if (
      !Array.isArray(applicationRows) ||
      applicationRows.length < 2
    ) {
      return response(404, {
        success: false,
        error: "Application not found.",
      });
    }

    const matchingApplicationIndexes = [];

    applicationRows.slice(1).forEach((row, index) => {
      if (normalize(row[0]) === applicationId) {
        matchingApplicationIndexes.push(index);
      }
    });

    if (matchingApplicationIndexes.length === 0) {
      return response(404, {
        success: false,
        error: "Application not found.",
      });
    }

    if (matchingApplicationIndexes.length > 1) {
      return response(409, {
        success: false,
        error: "Duplicate application IDs were found. No changes were made.",
      });
    }

    const applicationIndex = matchingApplicationIndexes[0];
    const rowNumber = applicationIndex + 2;
    const existingRow = applicationRows[rowNumber - 1];

    const reviewNotes = getRequestValue(
      requestData,
      "reviewNotes",
      existingRow[8]
    );

    const interviewStage = getRequestValue(
      requestData,
      "interviewStage",
      existingRow[10]
    );

    const interviewDate = getRequestValue(
      requestData,
      "interviewDate",
      existingRow[11]
    );

    const assignedInterviewer = getRequestValue(
      requestData,
      "assignedInterviewer",
      existingRow[12]
    );

    const interviewNotes = getRequestValue(
      requestData,
      "interviewNotes",
      existingRow[13]
    );

    if (
      interviewStage &&
      !ALLOWED_INTERVIEW_STAGES.includes(interviewStage)
    ) {
      return response(400, {
        success: false,
        error: "Invalid interview stage.",
      });
    }

    if (
      reviewNotes.length > 5000 ||
      interviewNotes.length > 5000 ||
      assignedInterviewer.length > 150 ||
      interviewDate.length > 40
    ) {
      return response(400, {
        success: false,
        error: "Review and interview fields exceed their allowed length.",
      });
    }

    const reviewerUsername = normalize(employee.Username);

    if (!reviewerUsername) {
      return response(403, {
        success: false,
        error: "Your employee username could not be verified.",
      });
    }

    const updatedAt = new Date().toISOString();

    const updatedRow = [
      existingRow[0] ?? "",
      existingRow[1] ?? "",
      existingRow[2] ?? "",
      existingRow[3] ?? "",
      existingRow[4] ?? "",
      status,
      existingRow[6] ?? "",
      updatedAt,
      reviewNotes,
      reviewerUsername,
      interviewStage,
      interviewDate,
      assignedInterviewer,
      interviewNotes,
    ];

    try {
      await updateSheetRow(
        `'Applications'!A${rowNumber}:N${rowNumber}`,
        [updatedRow]
      );
    } catch (sheetError) {
      try {
        const latestRows = await getSheetRows("'Applications'!A1:N");
        const matchingRows = latestRows.slice(1).filter(
          (row) => normalize(row[0]) === applicationId
        );
        const updateWasSaved = matchingRows.length === 1 && updatedRow.every(
          (value, index) => normalize(matchingRows[0][index]) === normalize(value)
        );
        if (!updateWasSaved) throw sheetError;
        console.warn("Application review was saved despite the spreadsheet request error; continuing:", applicationId);
      } catch (verificationError) {
        if (verificationError === sheetError) throw sheetError;
        console.error("Unable to verify application update outcome:", verificationError);
        throw sheetError;
      }
    }

    return response(200, {
      success: true,
      message: "Application updated successfully.",
      application: {
        applicationId,
        status,
        reviewedAt: updatedAt,
        reviewedBy: reviewerUsername,
        reviewNotes,
        interviewStage,
        interviewDate,
        assignedInterviewer,
        interviewNotes,
      },
    });
  } catch (error) {
    console.error("Update application failed:", error);

    return response(500, {
      success: false,
      error: "Unable to update the application.",
    });
  }
}
