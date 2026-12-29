import PDFDocument from "pdfkit";

import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";
import {
  getDisciplinarySheetRows,
} from "./utils/google-sheets-disciplinary.mjs";

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";
const HR_DEPARTMENT_ID = "Human_Resources";

const ALLOWED_REPORT_TYPES = [
  "executive",
  "staffing",
  "recruitment",
  "departments",
  "requests",
  "disciplinary",
  "operations",
  "comprehensive",
];

const jsonHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers: jsonHeaders,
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
      const key = normalize(column);

      if (key) {
        record[key] = row[index] ?? "";
      }
    });

    return record;
  });
}

function isActive(status) {
  return ["active", "true", "yes", "1"].includes(
    normalize(status).toLowerCase()
  );
}

function parseDate(value) {
  const normalized = normalize(value);

  if (!normalized) return null;

  const timestamp = Date.parse(normalized);

  return Number.isNaN(timestamp) ? null : timestamp;
}

function isWithinDateRange(value, startDate, endDate) {
  if (!startDate && !endDate) return true;

  const recordDate = parseDate(value);

  if (recordDate === null) return false;

  if (
    startDate &&
    recordDate < new Date(`${startDate}T00:00:00`).getTime()
  ) {
    return false;
  }

  if (
    endDate &&
    recordDate > new Date(`${endDate}T23:59:59.999`).getTime()
  ) {
    return false;
  }

  return true;
}

function validateDate(value) {
  if (!value) return true;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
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

function makeEmployeeMap(employees, departmentMap, roleMap) {
  const employeeIdCounts = new Map();

  for (const employee of employees) {
    const id = normalize(employee.EmployeeID);
    if (!id) continue;
    employeeIdCounts.set(id, (employeeIdCounts.get(id) || 0) + 1);
  }

  return new Map(
    employees
      .filter((employee) => {
        const id = normalize(employee.EmployeeID);
        return id && employeeIdCounts.get(id) === 1;
      })
      .map((employee) => [
        normalize(employee.EmployeeID),
        {
          employeeId: normalize(employee.EmployeeID),
          username: normalize(employee.Username),
          fullName: getFullName(employee),
          email: normalize(employee.Email),
          departmentId: normalize(employee.DepartmentID),
          department:
            departmentMap.get(
              normalize(employee.DepartmentID)
            ) || "Unassigned",
          position: normalize(employee.Position),
          role:
            roleMap.get(normalize(employee.RoleID)) || "Unassigned",
          accountStatus: normalize(employee.AccountStatus),
          createdAt: normalize(employee.CreatedAt),
          updatedAt: normalize(employee.UpdatedAt),
          lastLogin: normalize(employee.LastLogin),
        },
      ])
  );
}

function employeeDepartmentMatches(employee, selectedDepartmentId) {
  return (
    !selectedDepartmentId ||
    normalize(employee.DepartmentID) === selectedDepartmentId
  );
}

function recordDepartmentMatches(
  record,
  departmentId,
  employeeMap
) {
  if (!departmentId) return true;

  const employeeId = normalize(record.EmployeeID);
  const employee = employeeMap.get(employeeId);

  if (employee) {
    return employee.departmentId === departmentId;
  }

  return false;
}

function addSection(doc, title, records, fields, options = {}) {
  doc.addPage();

  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor("#172554")
    .text(title);

  doc.moveDown(0.35);

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#64748b")
    .text(`${records.length} record(s)`);

  doc.moveDown();

  if (!records.length) {
    doc
      .fontSize(10)
      .fillColor("#475569")
      .text("No records matched the selected report filters.");

    return;
  }

  records.forEach((record, index) => {
    if (doc.y > 690) {
      doc.addPage();
    }

    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#1e293b")
      .text(
        `${index + 1}. ${
          options.titleField
            ? normalize(record[options.titleField]) || "Record"
            : "Record"
        }`
      );

    doc.moveDown(0.25);

    fields.forEach(([label, field]) => {
      const value = normalize(record[field]);

      if (!value) return;

      doc
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor("#475569")
        .text(`${label}: `, {
          continued: true,
        });

      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#334155")
        .text(value, {
          width: 490,
        });
    });

    doc.moveDown(0.7);

    doc
      .strokeColor("#e2e8f0")
      .lineWidth(0.5)
      .moveTo(60, doc.y)
      .lineTo(550, doc.y)
      .stroke();

    doc.moveDown(0.5);
  });
}

function addSummary(doc, title, value) {
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("#172554")
    .text(title);

  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#334155")
    .text(String(value));

  doc.moveDown(0.6);
}

function generatePdf({
  reportTitle,
  generatedBy,
  startDate,
  endDate,
  departmentName,
  sections,
  summary,
}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "LETTER",
        margins: {
          top: 55,
          bottom: 55,
          left: 60,
          right: 60,
        },
        bufferPages: true,
        info: {
          Title: reportTitle,
          Author: "Royal Pixel Management Group LLC",
          Subject: "Royal Pixel Central Report",
        },
      });

      const chunks = [];

      doc.on("data", (chunk) => chunks.push(chunk));

      doc.on("error", reject);

      doc.on("end", () => {
        resolve(Buffer.concat(chunks));
      });

      // Cover page.
      doc
        .rect(0, 0, doc.page.width, 175)
        .fill("#172554");

      doc
        .font("Helvetica-Bold")
        .fontSize(22)
        .fillColor("#ffffff")
        .text("ROYAL PIXEL", 60, 55);

      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#cbd5e1")
        .text("MANAGEMENT GROUP LLC", 60, 85);

      doc
        .font("Helvetica-Bold")
        .fontSize(19)
        .fillColor("#172554")
        .text(reportTitle, 60, 215, {
          width: 480,
        });

      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#475569")
        .text(
          "ROYAL PIXEL CENTRAL | OFFICIAL ORGANIZATIONAL REPORT",
          60,
          250
        );

      doc.moveDown(2);

      addSummary(
        doc,
        "Generated",
        new Date().toLocaleString("en-US")
      );

      addSummary(doc, "Generated By", generatedBy);

      addSummary(
        doc,
        "Reporting Period",
        startDate || endDate
          ? `${startDate || "Beginning of available records"} through ${
              endDate || "Present"
            }`
          : "All available records"
      );

      addSummary(
        doc,
        "Department",
        departmentName || "All Departments"
      );

      doc.moveDown();

      doc
        .font("Helvetica-Bold")
        .fontSize(12)
        .fillColor("#172554")
        .text("Report Summary");

      doc.moveDown(0.6);

      summary.forEach(([label, value]) => {
        addSummary(doc, label, value);
      });

      sections.forEach((section) => {
        addSection(
          doc,
          section.title,
          section.records,
          section.fields,
          {
            titleField: section.titleField,
            ...(section.options || {}),
          }
        );
      });

      // Add page numbers and confidentiality footer.
      const pageRange = doc.bufferedPageRange();

      for (
        let pageIndex = pageRange.start;
        pageIndex < pageRange.start + pageRange.count;
        pageIndex++
      ) {
        doc.switchToPage(pageIndex);

        const pageNumber = pageIndex + 1;

        doc
          .font("Helvetica")
          .fontSize(7)
          .fillColor("#64748b")
          .text(
            "ROYAL PIXEL MANAGEMENT GROUP LLC | CONFIDENTIAL",
            60,
            doc.page.height - 38,
            {
              width: 350,
              lineBreak: false,
            }
          );

        doc.text(
          `Page ${pageNumber} of ${pageRange.count}`,
          450,
          doc.page.height - 38,
          {
            width: 100,
            align: "right",
            lineBreak: false,
          }
        );
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: jsonHeaders,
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

    const decodedToken = await adminAuth.verifyIdToken(
      token,
      true
    );

    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, {
        error: "Invalid request body.",
      });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse(400, {
        error: "Report data must be a valid object.",
      });
    }

    const reportType = normalize(body.reportType);
    const startDate = normalize(body.startDate);
    const endDate = normalize(body.endDate);

    // Department selected in the report filter.
    const selectedDepartmentId = normalize(body.department);

    if (!ALLOWED_REPORT_TYPES.includes(reportType)) {
      return jsonResponse(400, {
        error: "Invalid report type.",
      });
    }

    if (!validateDate(startDate) || !validateDate(endDate)) {
      return jsonResponse(400, {
        error: "Please provide valid reporting dates.",
      });
    }

    if (startDate && endDate && startDate > endDate) {
      return jsonResponse(400, {
        error: "The start date cannot be after the end date.",
      });
    }

    const needsDisciplinary =
      reportType === "disciplinary" ||
      reportType === "comprehensive";

    // Retrieve the main workbook.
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
      getSheetRows("'Applications'!A1:S"),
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

    // Match the authenticated Firebase account to an employee.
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
      (employee) => normalize(employee.EmployeeID) === employeeId
    );

    if (!employeeId || employeeIdMatches.length !== 1) {
      return jsonResponse(403, {
        error: "Your employee ID could not be uniquely verified.",
      });
    }

    const requestingDepartmentId = normalize(
      requestingEmployee.DepartmentID
    );
    const roleId = normalize(requestingEmployee.RoleID);

    const requestingDepartmentMatches = departments.filter(
      (department) =>
        normalize(department.DepartmentID) === requestingDepartmentId
    );
    const requestingRoleMatches = roles.filter(
      (role) => normalize(role.RoleID) === roleId
    );

    if (
      requestingDepartmentMatches.length !== 1 ||
      requestingRoleMatches.length !== 1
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

    const requestingRole = normalize(requestingRoleMatches[0].RoleName);
    const requestingDepartment = normalize(
      requestingDepartmentMatches[0].DepartmentName
    );

    const normalizedRole = requestingRole.toLowerCase();

    const normalizedDepartment =
      requestingDepartment.toLowerCase();

    const isAdministrator =
      normalizedRole === "administrator";

    const isDirector =
      normalizedRole === "director" ||
      normalize(requestingEmployee.Position).toLowerCase() === "director";

    const isExecutiveOffice =
      requestingDepartmentId === EXECUTIVE_DEPARTMENT_ID ||
      normalizedDepartment === "executive office";

    const isHumanResources =
      requestingDepartmentId === HR_DEPARTMENT_ID ||
      normalizedDepartment === "human resources";

    const canAccessReports =
      isAdministrator ||
      isDirector ||
      isExecutiveOffice ||
      isHumanResources;

    if (!canAccessReports) {
      return jsonResponse(403, {
        error: "You do not have permission to generate reports.",
      });
    }

    // Validate the selected department.
    if (
      selectedDepartmentId &&
      !departmentMap.has(selectedDepartmentId)
    ) {
      return jsonResponse(400, {
        error: "The selected department could not be found.",
      });
    }

    const departmentName = selectedDepartmentId
      ? departmentMap.get(selectedDepartmentId)
      : "";

    const employeeMap = makeEmployeeMap(
      employees,
      departmentMap,
      roleMap
    );

    const reportEmployeeName =
      getFullName(requestingEmployee) || employeeId;

    // Prepare filtered main workbook records.
    const filteredEmployees = employees.filter((employee) => {
      return (
        employeeDepartmentMatches(
          employee,
          selectedDepartmentId
        ) &&
        isWithinDateRange(
          employee.CreatedAt,
          startDate,
          endDate
        )
      );
    });

    const filteredDepartments = departments.filter(
      (department) =>
        (!selectedDepartmentId ||
          normalize(department.DepartmentID) === selectedDepartmentId)
    );

    const filteredApplications = applications.filter(
      (application) =>
        (!selectedDepartmentId ||
          normalize(application.DepartmentID) === selectedDepartmentId) &&
        isWithinDateRange(
          application.SubmittedAt,
          startDate,
          endDate
        )
    );

    const filteredRequests = requests.filter(
      (request) =>
        recordDepartmentMatches(
          request,
          selectedDepartmentId,
          employeeMap
        ) &&
        isWithinDateRange(
          request.SubmittedAt,
          startDate,
          endDate
        )
    );

    const filteredPasswordResetRequests =
      passwordResetRequests.filter(
        (request) =>
          recordDepartmentMatches(
            request,
            selectedDepartmentId,
            employeeMap
          ) &&
          isWithinDateRange(
            request.SubmittedAt,
            startDate,
            endDate
          )
      );

    const filteredAssignments = assignments.filter(
      (assignment) =>
        recordDepartmentMatches(
          assignment,
          selectedDepartmentId,
          employeeMap
        ) &&
        isWithinDateRange(
          assignment.AssignedAt,
          startDate,
          endDate
        )
    );

    const assignedProjectIds = new Set(
      filteredAssignments.map((assignment) =>
        normalize(assignment.ProjectID)
      )
    );

    const filteredProjects = projects.filter((project) => {
      const projectId = normalize(project.ProjectID);

      const matchesDepartment =
        !selectedDepartmentId || assignedProjectIds.has(projectId);

      return (
        matchesDepartment &&
        isWithinDateRange(
          project.CreatedAt,
          startDate,
          endDate
        )
      );
    });

    const employeeReportRecords = filteredEmployees.map(
      (employee) => {
        const mapped = employeeMap.get(
          normalize(employee.EmployeeID)
        );

        return {
          ...employee,
          DepartmentName: mapped?.department || "Unassigned",
          RoleName: mapped?.role || "Unassigned",
          FullName: mapped?.fullName || "",
        };
      }
    );

    const applicationReportRecords =
      filteredApplications.map((application) => ({
        ...application,
        DepartmentName:
          departmentMap.get(
            normalize(application.DepartmentID)
          ) || "Unassigned",
      }));

    const requestReportRecords = filteredRequests.map(
      (request) => ({
        ...request,
        EmployeeName:
          employeeMap.get(normalize(request.EmployeeID))
            ?.fullName || normalize(request.EmployeeID),
        DepartmentName:
          employeeMap.get(normalize(request.EmployeeID))
            ?.department || "Unassigned",
      })
    );

    const passwordResetReportRecords =
      filteredPasswordResetRequests.map((request) => ({
        ...request,
        EmployeeName:
          employeeMap.get(normalize(request.EmployeeID))
            ?.fullName || normalize(request.EmployeeID),
        DepartmentName:
          employeeMap.get(normalize(request.EmployeeID))
            ?.department || "Unassigned",
      }));

    const projectReportRecords = filteredProjects.map(
      (project) => ({
        ...project,
        AssignedEmployees: filteredAssignments
          .filter(
            (assignment) =>
              normalize(assignment.ProjectID) ===
              normalize(project.ProjectID)
          )
          .map(
            (assignment) =>
              employeeMap.get(
                normalize(assignment.EmployeeID)
              )?.fullName || normalize(assignment.EmployeeID)
          )
          .filter(Boolean)
          .join(", "),
      })
    );

    // Load the confidential disciplinary workbook only when needed.
    let reprimands = [];
    let strikeRecords = [];
    let investigations = [];
    let administrativeLeaves = [];
    let employmentSeparations = [];

    if (needsDisciplinary) {
      const [
        reprimandRows,
        strikeRows,
        investigationRows,
        leaveRows,
        separationRows,
      ] = await Promise.all([
        getDisciplinarySheetRows("'ReprimandRecords'!A4:O"),
        getDisciplinarySheetRows("'StrikeTracker'!A4:G"),
        getDisciplinarySheetRows("'InvestigationRegister'!A4:U"),
        getDisciplinarySheetRows("'AdministrativeLeave'!A4:S"),
        getDisciplinarySheetRows("'EmploymentSeparation'!A4:U"),
      ]);

      reprimands = rowsToObjects(reprimandRows);
      strikeRecords = rowsToObjects(strikeRows);
      investigations = rowsToObjects(investigationRows);
      administrativeLeaves = rowsToObjects(leaveRows);
      employmentSeparations = rowsToObjects(separationRows);
    }

    let filteredReprimands = reprimands.filter(
      (record) =>
        (!selectedDepartmentId ||
          normalize(record.Department) === departmentName) &&
        isWithinDateRange(
          record.IssuedDate,
          startDate,
          endDate
        )
    );

    let filteredStrikeRecords = strikeRecords.filter(
      (record) =>
        (!selectedDepartmentId ||
          normalize(record.Department) === departmentName)
    );

    let filteredInvestigations = investigations.filter(
      (record) =>
        (!selectedDepartmentId ||
          normalize(record.Department) === departmentName) &&
        isWithinDateRange(
          record.DateReportReceived,
          startDate,
          endDate
        )
    );

    let filteredAdministrativeLeaves =
      administrativeLeaves.filter(
        (record) =>
          (!selectedDepartmentId ||
            normalize(record.Department) === departmentName) &&
          isWithinDateRange(
            record.EffectiveDate,
            startDate,
            endDate
          )
      );

    let filteredEmploymentSeparations =
      employmentSeparations.filter(
        (record) =>
          (!selectedDepartmentId ||
            normalize(record.Department) === departmentName) &&
          isWithinDateRange(
            record.TerminationEffectiveDate ||
              record.NoticeSubmissionDate,
            startDate,
            endDate
          )
      );

    // Directors may only see formal employment reviews specifically assigned
    // to them. They do not receive the full disciplinary workbook.
    const hasFullDisciplinaryAccess =
      isAdministrator || isExecutiveOffice || isHumanResources;

    if (isDirector && !hasFullDisciplinaryAccess) {
      filteredInvestigations = filteredInvestigations.filter(
        (record) =>
          normalize(record.DepartmentDirectorEmployeeID) === employeeId &&
          normalize(record.ReviewType).toLowerCase().includes("formal")
      );

      const assignedInvestigationIds = new Set(
        filteredInvestigations
          .map((record) => normalize(record.InvestigationID))
          .filter(Boolean)
      );

      // Include only reprimands and administrative-leave records linked to
      // one of the director's assigned formal employment reviews.
      filteredReprimands = filteredReprimands.filter(
        (record) =>
          normalize(record.InvestigationID) &&
          assignedInvestigationIds.has(normalize(record.InvestigationID))
      );

      filteredAdministrativeLeaves = filteredAdministrativeLeaves.filter(
        (record) =>
          normalize(record.InvestigationID) &&
          assignedInvestigationIds.has(normalize(record.InvestigationID))
      );

      // These records have no reliable assignment link to a director's
      // formal review, so they are excluded from director-generated reports.
      filteredStrikeRecords = [];
      filteredEmploymentSeparations = [];
    }

    const sections = [];
    const summary = [];

    const addCount = (label, records) => {
      summary.push([
        label,
        Array.isArray(records) ? records.length : records,
      ]);
    };

    const addEmployeeSection = () => {
      addCount("Employee Records", employeeReportRecords);

      sections.push({
        title: "Staffing Records",
        records: employeeReportRecords,
        titleField: "FullName",
        fields: [
          ["Employee ID", "EmployeeID"],
          ["Name", "FullName"],
          ["Username", "Username"],
          ["Email", "Email"],
          ["Department", "DepartmentName"],
          ["Position", "Position"],
          ["Role", "RoleName"],
          ["Account Status", "AccountStatus"],
          ["Created", "CreatedAt"],
          ["Last Login", "LastLogin"],
        ],
      });
    };

    const addRecruitmentSection = () => {
      addCount("Applications", applicationReportRecords);

      sections.push({
        title: "Recruitment Records",
        records: applicationReportRecords,
        titleField: "ApplicantName",
        fields: [
          ["Application ID", "ApplicationID"],
          ["Applicant", "ApplicantName"],
          ["Position Applied For", "PositionAppliedFor"],
          ["Department", "DepartmentName"],
          ["Status", "Status"],
          ["Submitted", "SubmittedAt"],
          ["Reviewed", "ReviewedAt"],
          ["Reviewed By", "ReviewedBy"],
          ["Review Notes", "ReviewNotes"],
          ["Interview Stage", "InterviewStage"],
          ["Interview Date", "InterviewDate"],
          ["Assigned Interviewer", "AssignedInterviewer"],
          ["Interview Notes", "InterviewNotes"],
          ["Age Group", "AgeGroup"],
          ["Email", "EmailAddress"],
          ["Why Join", "WhyJoin"],
          ["Resume / References", "ResumeOrReferencesURL"],
          ["Additional Information", "AdditionalInformation"],
        ],
      });
    };

    const addDepartmentSection = () => {
      const departmentRecords = filteredDepartments.map(
        (department) => {
          const departmentEmployees = employees.filter(
            (employee) =>
              normalize(employee.DepartmentID) ===
              normalize(department.DepartmentID)
          );

          return {
            ...department,
            EmployeeCount: departmentEmployees.length,
            ActiveEmployeeCount: departmentEmployees.filter(
              (employee) => isActive(employee.AccountStatus)
            ).length,
          };
        }
      );

      addCount("Departments", departmentRecords);

      sections.push({
        title: "Department Records",
        records: departmentRecords,
        titleField: "DepartmentName",
        fields: [
          ["Department ID", "DepartmentID"],
          ["Department", "DepartmentName"],
          ["Description", "Description"],
          ["Department Head", "DepartmentHead"],
          ["Active", "IsActive"],
          ["Total Employees", "EmployeeCount"],
          ["Active Employees", "ActiveEmployeeCount"],
        ],
      });
    };

    const addRequestsSection = () => {
      addCount("General Requests", requestReportRecords);

      addCount(
        "Password Reset Requests",
        passwordResetReportRecords
      );

      sections.push({
        title: "Employee Requests",
        records: requestReportRecords,
        titleField: "Subject",
        fields: [
          ["Request ID", "RequestID"],
          ["Employee", "EmployeeName"],
          ["Department", "DepartmentName"],
          ["Type", "RequestType"],
          ["Subject", "Subject"],
          ["Description", "Description"],
          ["Status", "Status"],
          ["Submitted", "SubmittedAt"],
          ["Reviewed", "ReviewedAt"],
          ["Reviewed By", "ReviewedBy"],
          ["Review Notes", "ReviewNotes"],
        ],
      });

      sections.push({
        title: "Password Reset Requests",
        records: passwordResetReportRecords,
        titleField: "RequestID",
        fields: [
          ["Request ID", "RequestID"],
          ["Employee", "EmployeeName"],
          ["Department", "DepartmentName"],
          ["Username", "Username"],
          ["Reason", "Reason"],
          ["Status", "RequestStatus"],
          ["Submitted", "SubmittedAt"],
          ["Reviewed By", "ReviewedBy"],
          ["Reviewed", "ReviewedAt"],
          ["Resolution", "Resolution"],
          ["Resolved", "ResolvedAt"],
        ],
      });
    };

    const addOperationsSection = () => {
      addCount("Projects", projectReportRecords);

      addCount("Project Assignments", filteredAssignments);

      sections.push({
        title: "Projects",
        records: projectReportRecords,
        titleField: "ProjectName",
        fields: [
          ["Project ID", "ProjectID"],
          ["Project", "ProjectName"],
          ["Description", "Description"],
          ["Status", "Status"],
          ["Start Date", "StartDate"],
          ["Target Date", "TargetDate"],
          ["Created", "CreatedAt"],
          ["Updated", "UpdatedAt"],
          ["Assigned Employees", "AssignedEmployees"],
        ],
      });

      sections.push({
        title: "Project Assignments",
        records: filteredAssignments.map((assignment) => ({
          ...assignment,
          EmployeeName:
            employeeMap.get(normalize(assignment.EmployeeID))
              ?.fullName || normalize(assignment.EmployeeID),
          DepartmentName:
            employeeMap.get(normalize(assignment.EmployeeID))
              ?.department || "Unassigned",
        })),
        titleField: "AssignmentID",
        fields: [
          ["Assignment ID", "AssignmentID"],
          ["Project ID", "ProjectID"],
          ["Employee ID", "EmployeeID"],
          ["Employee", "EmployeeName"],
          ["Department", "DepartmentName"],
          ["Assigned At", "AssignedAt"],
          ["Assigned By", "AssignedBy"],
        ],
      });

      sections.push({
        title: "General Operational Requests",
        records: requestReportRecords,
        titleField: "Subject",
        fields: [
          ["Request ID", "RequestID"],
          ["Employee", "EmployeeName"],
          ["Department", "DepartmentName"],
          ["Type", "RequestType"],
          ["Subject", "Subject"],
          ["Status", "Status"],
          ["Submitted", "SubmittedAt"],
          ["Reviewed By", "ReviewedBy"],
        ],
      });
    };

    const addDisciplinarySection = () => {
      addCount("Reprimand Records", filteredReprimands);
      addCount("Strike Tracker Records", filteredStrikeRecords);
      addCount("Investigations", filteredInvestigations);

      addCount(
        "Administrative Leave Records",
        filteredAdministrativeLeaves
      );

      addCount(
        "Employment Separation Records",
        filteredEmploymentSeparations
      );

      sections.push({
        title: "Reprimand Records",
        records: filteredReprimands,
        titleField: "EmployeeName",
        fields: [
          ["Reprimand ID", "ReprimandID"],
          ["Employee ID", "EmployeeID"],
          ["Employee", "EmployeeName"],
          ["Department", "Department"],
          ["Position", "Position"],
          ["Reprimand Type", "ReprimandType"],
          ["Description", "Description"],
          ["Issued Date", "IssuedDate"],
          ["Expiration Date", "ExpirationDate"],
          ["Issued By", "IssuedBy"],
          ["Employee Signed", "EmployeeSigned"],
          ["Refused to Sign", "EmployeeRefusedToSign"],
          ["Investigation ID", "InvestigationID"],
          ["Status", "Status"],
          ["Document", "DocumentURL"],
        ],
      });

      sections.push({
        title: "Strike Tracker",
        records: filteredStrikeRecords,
        titleField: "EmployeeName",
        fields: [
          ["Employee ID", "EmployeeID"],
          ["Employee", "EmployeeName"],
          ["Department", "Department"],
          ["Active Strike Count", "ActiveStrikeCount"],
          ["Formal Review Required", "FormalReviewRequired"],
          [
            "Nearest Active Strike Expiration",
            "NearestActiveStrikeExpiration",
          ],
          ["Management Notes", "ManagementNotes"],
        ],
      });

      sections.push({
        title: "Investigation Register",
        records: filteredInvestigations,
        titleField: "InvestigationID",
        fields: [
          ["Investigation ID", "InvestigationID"],
          ["Report Received", "DateReportReceived"],
          ["Investigation Opened", "DateInvestigationOpened"],
          ["Assigned Investigator", "AssignedInvestigator"],
          ["Investigator Position", "InvestigatorPosition"],
          ["Employee ID", "EmployeeID"],
          ["Employee", "EmployeeName"],
          ["Department", "Department"],
          ["Allegation Summary", "AllegationSummary"],
          ["Administrative Leave Issued", "AdministrativeLeaveIssued"],
          ["Review Status", "ReviewStatus"],
          ["Target Review Days", "TargetReviewDays"],
          ["Completion Date", "CompletionDate"],
          ["Finding", "Finding"],
          ["Recommended Action", "RecommendedAction"],
          ["Executive Review Status", "ExecutiveReviewStatus"],
          ["Outcome Notification Date", "OutcomeNotificationDate"],
          ["Document", "DocumentURL"],
          ["Notes", "Notes"],
          ["Review Type", "ReviewType"],
          [
            "Department Director Employee ID",
            "DepartmentDirectorEmployeeID",
          ],
        ],
      });

      sections.push({
        title: "Administrative Leave",
        records: filteredAdministrativeLeaves,
        titleField: "LeaveID",
        fields: [
          ["Leave ID", "LeaveID"],
          ["Employee ID", "EmployeeID"],
          ["Employee", "EmployeeName"],
          ["Department", "Department"],
          ["Position", "Position"],
          ["Classification", "LeaveClassification"],
          ["Reason Summary", "ReasonSummary"],
          ["Effective Date", "EffectiveDate"],
          ["Effective Time", "EffectiveTime"],
          ["Investigation ID", "InvestigationID"],
          ["Formal Review ID", "FormalReviewID"],
          ["Reviewing Authority", "ReviewingAuthority"],
          ["Expected Review Period Days", "ExpectedReviewPeriodDays"],
          ["Status", "Status"],
          ["Resolution Date", "ResolutionDate"],
          ["Resolution", "Resolution"],
          ["Notice Document", "NoticeDocumentURL"],
          ["Issued By", "IssuedBy"],
          ["Notes", "Notes"],
        ],
      });

      sections.push({
        title: "Employment Separation",
        records: filteredEmploymentSeparations,
        titleField: "SeparationID",
        fields: [
          ["Separation ID", "SeparationID"],
          ["Employee ID", "EmployeeID"],
          ["Employee", "EmployeeName"],
          ["Department", "Department"],
          ["Position", "Position"],
          ["Separation Type", "SeparationType"],
          ["Notice Submission Date", "NoticeSubmissionDate"],
          ["Required Notice Days", "RequiredNoticeDays"],
          ["Intended Final Date", "IntendedFinalDate"],
          ["Confirmed Final Date", "ConfirmedFinalDate"],
          ["Termination Effective Date", "TerminationEffectiveDate"],
          ["Reason Category", "ReasonCategory"],
          ["Notice Document", "NoticeDocumentURL"],
          ["Access Revocation Required", "AccessRevocationRequired"],
          ["Access Revocation Date", "AccessRevocationDate"],
          ["Access Revocation Time", "AccessRevocationTime"],
          ["Access Revoked By", "AccessRevokedBy"],
          ["Property Returned", "PropertyReturned"],
          ["Personnel Record Updated", "PersonnelRecordUpdated"],
          ["Recorded By", "RecordedBy"],
          ["Notes", "Notes"],
        ],
      });
    };

    // Build the selected report.
    switch (reportType) {
      case "executive":
        addCount(
          "Active Employees",
          employees.filter((employee) =>
            isActive(employee.AccountStatus)
          ).length
        );

        addCount("Departments", filteredDepartments);
        addCount("Applications", applicationReportRecords);
        addCount("General Requests", requestReportRecords);
        addCount("Projects", projectReportRecords);

        addDepartmentSection();
        addEmployeeSection();
        addRecruitmentSection();
        addRequestsSection();
        addOperationsSection();
        break;

      case "staffing":
        addEmployeeSection();
        break;

      case "recruitment":
        addRecruitmentSection();
        break;

      case "departments":
        addDepartmentSection();
        addEmployeeSection();
        break;

      case "requests":
        addRequestsSection();
        break;

      case "disciplinary":
        addDisciplinarySection();
        break;

      case "operations":
        addOperationsSection();
        break;

      case "comprehensive":
        addDepartmentSection();
        addEmployeeSection();
        addRecruitmentSection();
        addRequestsSection();
        addOperationsSection();
        addDisciplinarySection();
        break;
    }

    const reportTitles = {
      executive: "Executive Overview Report",
      staffing: "Staffing Report",
      recruitment: "Recruitment Report",
      departments: "Department Report",
      requests: "Requests Report",
      disciplinary: "Disciplinary Report",
      operations: "Operations Report",
      comprehensive: "Comprehensive Organizational Report",
    };

    const pdfBuffer = await generatePdf({
      reportTitle: reportTitles[reportType],
      generatedBy: `${reportEmployeeName} (${requestingRole})`,
      startDate,
      endDate,
      departmentName,
      sections,
      summary,
    });

    const safeReportType = reportType.replace(
      /[^a-z0-9-]/gi,
      "-"
    );

    const filename = `Royal-Pixel-${safeReportType}-Report-${new Date()
      .toISOString()
      .slice(0, 10)}.pdf`;

    return {
      statusCode: 200,
      isBase64Encoded: true,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
      body: pdfBuffer.toString("base64"),
    };
  } catch (error) {
    console.error("Generate report error:", error);

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return jsonResponse(401, {
        error:
          "Your session is invalid or expired. Please sign in again.",
      });
    }

    return jsonResponse(500, {
      error: "Unable to generate the requested report.",
    });
  }
};