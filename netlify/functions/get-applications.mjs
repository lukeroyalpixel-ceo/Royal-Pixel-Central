
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
};

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function rowsToObjects(rows) {
  if (!Array.isArray(rows) || rows.length < 2) {
    return [];
  }

  const columnHeaders = rows[0].map((header) =>
    String(header || "").trim()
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

function normalize(value) {
  return String(value ?? "").trim();
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers,
      body: "",
    };
  }

  if (event.httpMethod !== "GET") {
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

    const token = authorization.slice(7);

    let decodedToken;

    try {
      decodedToken = await adminAuth.verifyIdToken(token, true);
    } catch {
      return response(401, {
        success: false,
        error: "Invalid or expired authentication session.",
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
      getSheetRows("'Applications'!A1:S"),
    ]);

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);
    const applications = rowsToObjects(applicationRows);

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

    if (
      normalize(employee.AccountStatus).toLowerCase() !== "active"
    ) {
      return response(403, {
        success: false,
        error: "Your employee account is not active.",
      });
    }

    const employeeRoleMatches = roles.filter(
      (role) =>
        normalize(role.RoleID) === normalize(employee.RoleID)
    );
    const employeeDepartmentMatches = departments.filter(
      (department) =>
        normalize(department.DepartmentID) ===
        normalize(employee.DepartmentID)
    );

    if (
      employeeRoleMatches.length !== 1 ||
      employeeDepartmentMatches.length !== 1
    ) {
      return response(403, {
        success: false,
        error: "Your current role and department could not be uniquely verified.",
      });
    }

    const roleName = normalize(employeeRoleMatches[0].RoleName);
    const departmentName = normalize(
      employeeDepartmentMatches[0].DepartmentName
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
        error: "You do not have permission to view applications.",
      });
    }

    const departmentIdCounts = new Map();
    for (const department of departments) {
      const id = normalize(department.DepartmentID);
      if (!id) continue;
      departmentIdCounts.set(id, (departmentIdCounts.get(id) || 0) + 1);
    }

    const departmentLookup = new Map(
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

    const formattedApplications = applications
      .filter((application) =>
        normalize(application.ApplicationID)
      )
      .map((application) => ({
        applicationId: normalize(application.ApplicationID),
        applicantName: normalize(application.ApplicantName),
        applicantUsername: normalize(
          application.ApplicantUsername
        ),
        positionAppliedFor: normalize(
          application.PositionAppliedFor
        ),
        departmentId: normalize(application.DepartmentID),
        departmentName:
          departmentLookup.get(
            normalize(application.DepartmentID)
          ) || "Unassigned",
        status: normalize(application.Status),
        submittedAt: normalize(application.SubmittedAt),
        reviewedAt: normalize(application.ReviewedAt),
        reviewNotes: normalize(application.ReviewNotes),
        reviewedBy: normalize(application.ReviewedBy),

        // Interview information (Columns K:N)
        interviewStage:
          normalize(application.InterviewStage) ||
          "Application Received",
        interviewDate: normalize(application.InterviewDate),
        assignedInterviewer: normalize(
          application.AssignedInterviewer
        ),
        interviewNotes: normalize(application.InterviewNotes),

        // Applicant information and supporting document (Columns O:S).
        ageGroup: normalize(application.AgeGroup),
        emailAddress: normalize(application.EmailAddress),
        whyJoin: normalize(application.WhyJoin),
        resumeOrReferencesUrl: normalize(application.ResumeOrReferencesURL),
        additionalInformation: normalize(application.AdditionalInformation),
      }));

    return response(200, {
      success: true,
      applications: formattedApplications,
      permissions: {
        canReviewApplications: true,
        isAdministrator,
        isDirector,
        isExecutiveOffice,
        isHumanResources,
      },
    });
  } catch (error) {
    console.error("Get applications failed:", error);

    return response(500, {
      success: false,
      error: "Unable to retrieve applications.",
    });
  }
}
