import { randomUUID } from "node:crypto";
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows, updateSheetRow } from "./utils/google-sheets.mjs";
import {
  appendDisciplinarySheetRow,
  ensureDisciplinaryRequestSheet,
  getDisciplinarySheetRows,
  updateDisciplinarySheetRow,
} from "./utils/google-sheets-disciplinary.mjs";
import { sendDiscordNotification } from "./utils/discord-notifications.mjs";
import { uploadTerminationAttachment, getTerminationAttachment } from "./utils/google-drive.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const TRANSFER_HEADERS = [
  "RequestID", "EmployeeID", "EmployeeName", "EmployeePosition",
  "FromDepartmentID", "FromDepartmentName", "ToDepartmentID", "ToDepartmentName",
  "Reason", "Status", "InitiatedByEmployeeID", "InitiatedByName",
  "InitiatedByDepartmentID", "InitiatedAt", "UpdatedByEmployeeID",
  "UpdatedByName", "UpdatedAt", "DecisionReason",
];
const TERMINATION_HEADERS = [
  "RequestID", "EmployeeID", "EmployeeName", "EmployeePosition",
  "EmployeeDepartmentID", "EmployeeDepartmentName", "Reason",
  "AttachedDisciplinaryRecords", "Status", "InitiatedByEmployeeID",
  "InitiatedByName", "InitiatedAt", "ReviewedByEmployeeID", "ReviewedByName",
  "ReviewedAt", "ReviewDecision", "ReviewReason", "ExecutedByEmployeeID",
  "ExecutedByName", "ExecutedAt",
];

const TRANSFER_SHEET = "TransferRequests";
const TERMINATION_SHEET = "TerminationRequests";

function reply(statusCode, data) {
  return { statusCode, headers, body: JSON.stringify(data) };
}
function norm(value) { return String(value ?? "").trim(); }
function lower(value) { return norm(value).toLowerCase(); }
function active(value) { return ["active", "true", "yes", "1"].includes(lower(value)); }
function objects(rows) {
  if (!rows || rows.length < 2) return [];
  return rows.slice(1).map((row) => Object.fromEntries(
    rows[0].map((header, index) => [norm(header), row[index] ?? ""])
  ));
}
function colLetter(number) {
  let result = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor((number - 1) / 26);
  }
  return result;
}
function fullName(employee) {
  return [norm(employee.FirstName), norm(employee.LastName)].filter(Boolean).join(" ") || norm(employee.Username);
}
function isExec(employee, department) {
  return norm(employee.DepartmentID) === "Executive_Office" || lower(department?.DepartmentName) === "executive office";
}
function isHr(employee, department) {
  return norm(employee.DepartmentID) === "Human_Resources" || lower(department?.DepartmentName) === "human resources";
}
function isDirector(employee, role) {
  return lower(employee.Position) === "director" || lower(role?.RoleName) === "director";
}
function departmentFor(departments, id) {
  const matches = departments.filter((item) => norm(item.DepartmentID) === norm(id));
  return matches.length === 1 ? matches[0] : null;
}
function employeeFor(employees, id) {
  const matches = employees.filter((item) => norm(item.EmployeeID) === norm(id));
  return matches.length === 1 ? matches[0] : null;
}
function employeeSheetRow(rows, employeeId) {
  const matches = [];
  rows.slice(1).forEach((row, index) => {
    if (norm(row[rows[0].indexOf("EmployeeID")]) === employeeId) matches.push(index + 2);
  });
  return matches.length === 1 ? matches[0] : null;
}
async function identify(event) {
  const authorization = event.headers?.authorization || event.headers?.Authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return { error: reply(401, { error: "Authentication required." }) };

  const decoded = await adminAuth.verifyIdToken(token, true);
  const [employeeRows, departmentRows, roleRows] = await Promise.all([
    getSheetRows("'Employees'!A1:Z"),
    getSheetRows("'Departments'!A1:E"),
    getSheetRows("'Roles'!A1:E"),
  ]);
  const employees = objects(employeeRows);
  const departments = objects(departmentRows);
  const roles = objects(roleRows);
  const matches = employees.filter((item) => norm(item.FirebaseUID) === decoded.uid);
  if (matches.length !== 1 || !active(matches[0].AccountStatus)) {
    return { error: reply(403, { error: "Your active employee record could not be verified." }) };
  }
  const requester = matches[0];
  const requesterDepartment = departmentFor(departments, requester.DepartmentID);
  const roleMatches = roles.filter((item) => norm(item.RoleID) === norm(requester.RoleID));
  if (!requesterDepartment || roleMatches.length !== 1) {
    return { error: reply(403, { error: "Your current department and role could not be uniquely verified." }) };
  }
  const requesterIsDirector = isDirector(requester, roleMatches[0]);
  const isHumanResources = isHr(requester, requesterDepartment);
  const isExecutive = isExec(requester, requesterDepartment);
  const hrPositionValues = [requester.Position, requester.Title, roleMatches[0].RoleName].map(lower);
  const isHumanResourceSupervisor = isHumanResources && hrPositionValues.some((value) =>
    ["supervisor", "human resource supervisor", "human resources supervisor", "hr supervisor"].includes(value)
  );
  const isHumanResourceDirector = isHumanResources && hrPositionValues.some((value) =>
    ["director", "human resource director", "human resources director", "hr director"].includes(value)
  );
  const canExecuteTermination = isExecutive || isHumanResourceSupervisor || isHumanResourceDirector;
  const departmentHeadId = norm(requesterDepartment.DepartmentHeadEmployeeID);
  const legacyDirectors = employees.filter((employee) =>
    active(employee.AccountStatus) &&
    norm(employee.DepartmentID) === norm(requester.DepartmentID) &&
    lower(employee.Position) === "director"
  );
  const isDepartmentHead = departmentHeadId
    ? norm(requester.EmployeeID) === departmentHeadId
    : requesterIsDirector && legacyDirectors.length === 1 &&
      norm(legacyDirectors[0].EmployeeID) === norm(requester.EmployeeID);

  return {
    requester, requesterDepartment, requesterRole: roleMatches[0],
    employees, departments, roles, employeeRows,
    isExecutive,
    isHumanResources,
    isDirector: requesterIsDirector,
    isHumanResourceSupervisor,
    isHumanResourceDirector,
    canExecuteTermination,
    isDepartmentHead,
  };
}
async function notify(title, description, fields) {
  try { await sendDiscordNotification({ title, description, fields }); }
  catch (error) { console.error("Personnel Discord notification failed:", error.message); }
}
async function readRequestSheet(title, schema) {
  await ensureDisciplinaryRequestSheet(title, schema);
  const rows = await getDisciplinarySheetRows(`'${title}'!A1:Z`);
  return { rows, records: objects(rows) };
}
function recordRow(headersRow, record) {
  return headersRow.map((header) => record[header] ?? "");
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") return reply(405, { error: "Method not allowed." });

  try {
    const auth = await identify(event);
    if (auth.error) return auth.error;
    const {
      requester, employees, departments, roles,
      employeeRows, isExecutive, isHumanResources, isDirector, isDepartmentHead,
      canExecuteTermination,
    } = auth;
    const privileged = isExecutive || isHumanResources;
    const requesterName = fullName(requester);

    if (event.httpMethod === "GET") {
      if (!isDirector && !privileged) {
        return reply(200, {
          success: true,
          transfers: [],
          terminations: [],
          permissions: {
            canSubmitTransfer: false,
            canReviewTransfer: false,
            canSubmitTermination: false,
            canReviewTermination: false,
            canExecuteTermination: false,
          },
        });
      }
      const [transferData, terminationData] = await Promise.all([
        readRequestSheet(TRANSFER_SHEET, TRANSFER_HEADERS),
        readRequestSheet(TERMINATION_SHEET, TERMINATION_HEADERS),
      ]);
      const transfers = (isDirector || privileged)
        ? transferData.records.filter((record) =>
            privileged ||
            norm(record.FromDepartmentID) === norm(requester.DepartmentID) ||
            norm(record.ToDepartmentID) === norm(requester.DepartmentID) ||
            norm(record.InitiatedByEmployeeID) === norm(requester.EmployeeID)
          )
        : [];
      const terminations = privileged
        ? terminationData.records
        : isDirector
          ? terminationData.records.filter((record) =>
              norm(record.InitiatedByEmployeeID) === norm(requester.EmployeeID)
            )
          : [];
      return reply(200, {
        success: true,
        transfers,
        terminations,
        permissions: {
          canSubmitTransfer: isDirector || privileged,
          canReviewTransfer: isDepartmentHead || privileged,
          canSubmitTermination: isDirector || privileged,
          canReviewTermination: privileged,
          canExecuteTermination,
        },
      });
    }

    let body;
    try { body = JSON.parse(event.body || "{}"); }
    catch { return reply(400, { error: "Invalid request body." }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply(400, { error: "Request body must be an object." });
    }

    const action = norm(body.action);
    const now = new Date().toISOString();

    if (action === "download-termination-attachment") {
      if (!privileged) return reply(403, { error: "Only Human Resources or Executive Office may access termination evidence." });
      const requestId = norm(body.requestId);
      const fileId = norm(body.fileId);
      if (!requestId || !fileId) return reply(400, { error: "A termination request and attachment are required." });
      const data = await readRequestSheet(TERMINATION_SHEET, TERMINATION_HEADERS);
      const matching = data.records.filter((record) => norm(record.RequestID) === requestId);
      if (matching.length !== 1) return reply(matching.length ? 409 : 404, { error: "The termination request could not be uniquely found." });
      let linkedFiles = [];
      try { linkedFiles = JSON.parse(matching[0].AttachedDisciplinaryRecords || "[]"); } catch { /* malformed stored attachment data */ }
      if (!linkedFiles.some((file) => norm(file.fileId) === fileId)) {
        return reply(403, { error: "That file is not attached to the selected termination request." });
      }
      const file = await getTerminationAttachment(fileId);
      return reply(200, {
        success: true,
        fileName: file.fileName,
        mimeType: file.mimeType,
        base64Data: file.buffer.toString("base64"),
      });
    }

    if (action === "submit-transfer") {
      if (!isDirector && !privileged) return reply(403, { error: "Only Directors, HR, or Executive Office may submit transfer requests." });
      const employeeId = norm(body.employeeId);
      const targetDepartmentId = norm(body.toDepartmentId);
      const reason = norm(body.reason);
      if (!employeeId || !targetDepartmentId || !reason) return reply(400, { error: "Employee, destination department, and reason are required." });
      const employee = employeeFor(employees, employeeId);
      if (!employee || !active(employee.AccountStatus)) return reply(404, { error: "The active employee could not be found." });
      if (!privileged && norm(employee.DepartmentID) !== norm(requester.DepartmentID)) return reply(403, { error: "Directors may only request transfers for employees in their own department." });
      const destination = departmentFor(departments, targetDepartmentId);
      const source = departmentFor(departments, employee.DepartmentID);
      if (!destination || !active(destination.IsActive) || !source) return reply(400, { error: "The source or destination department is invalid or inactive." });
      if (norm(source.DepartmentID) === norm(destination.DepartmentID)) return reply(400, { error: "The employee is already assigned to that department." });
      const data = await readRequestSheet(TRANSFER_SHEET, TRANSFER_HEADERS);
      if (data.records.some((record) => norm(record.EmployeeID) === employeeId && lower(record.Status) === "pending")) {
        return reply(409, { error: "This employee already has a pending transfer request." });
      }
      const request = {
        RequestID: randomUUID(), EmployeeID: employeeId, EmployeeName: fullName(employee),
        EmployeePosition: norm(employee.Position), FromDepartmentID: norm(source.DepartmentID),
        FromDepartmentName: norm(source.DepartmentName), ToDepartmentID: norm(destination.DepartmentID),
        ToDepartmentName: norm(destination.DepartmentName), Reason: reason.slice(0, 4000),
        Status: "Pending", InitiatedByEmployeeID: norm(requester.EmployeeID),
        InitiatedByName: requesterName, InitiatedByDepartmentID: norm(requester.DepartmentID),
        InitiatedAt: now, UpdatedByEmployeeID: norm(requester.EmployeeID),
        UpdatedByName: requesterName, UpdatedAt: now, DecisionReason: "",
      };
      await appendDisciplinarySheetRow(`'${TRANSFER_SHEET}'!A:R`, recordRow(TRANSFER_HEADERS, request));
      await notify("Employee Transfer Requested", `${request.EmployeeName} has a pending transfer request.`, [
        { name: "From", value: request.FromDepartmentName, inline: true },
        { name: "To", value: request.ToDepartmentName, inline: true },
        { name: "Initiated By", value: requesterName, inline: true },
        { name: "Request ID", value: request.RequestID },
      ]);
      return reply(201, { success: true, request });
    }

    if (action === "decide-transfer") {
      if (!isDirector && !privileged) return reply(403, { error: "Only department Directors, HR, or Executive Office may decide transfer requests." });
      const requestId = norm(body.requestId);
      const decision = lower(body.decision);
      const reason = norm(body.reason);
      if (!requestId || !["accept", "decline"].includes(decision)) return reply(400, { error: "A transfer request and valid decision are required." });
      if (decision === "decline" && !reason) return reply(400, { error: "A reason is required to decline a transfer." });
      const data = await readRequestSheet(TRANSFER_SHEET, TRANSFER_HEADERS);
      const found = data.records.map((record, index) => ({ record, rowNumber: index + 2 }))
        .filter((item) => norm(item.record.RequestID) === requestId);
      if (found.length !== 1) return reply(found.length ? 409 : 404, { error: "The transfer request could not be uniquely found." });
      const { record, rowNumber } = found[0];
      if (lower(record.Status) !== "pending") return reply(409, { error: "This transfer request is no longer pending." });
      const targetDepartment = departmentFor(departments, record.ToDepartmentID);
      const designatedHeadId = norm(targetDepartment?.DepartmentHeadEmployeeID);
      const receivingDirectors = employees.filter((candidate) =>
        active(candidate.AccountStatus) &&
        norm(candidate.DepartmentID) === norm(record.ToDepartmentID) &&
        (lower(candidate.Position) === "director" ||
          roles.some((role) => norm(role.RoleID) === norm(candidate.RoleID) && lower(role.RoleName) === "director"))
      );
      const isReceivingHead = norm(requester.DepartmentID) === norm(record.ToDepartmentID) &&
        (designatedHeadId
          ? norm(requester.EmployeeID) === designatedHeadId
          : isDirector && receivingDirectors.length === 1 && norm(receivingDirectors[0].EmployeeID) === norm(requester.EmployeeID));
      if (!isReceivingHead && !privileged) return reply(403, { error: "Only the designated receiving department head, HR, or Executive Office may decide this transfer." });
      const employee = employeeFor(employees, record.EmployeeID);
      if (!employee || norm(employee.DepartmentID) !== norm(record.FromDepartmentID)) return reply(409, { error: "The employee's department has changed since this request was submitted." });
      if (!targetDepartment) return reply(409, { error: "The receiving department no longer exists." });
      const updated = { ...record, Status: decision === "accept" ? "Accepted" : "Declined",
        UpdatedByEmployeeID: norm(requester.EmployeeID), UpdatedByName: requesterName,
        UpdatedAt: now, DecisionReason: decision === "decline" ? reason.slice(0, 4000) : "" };
      let transferRollback = null;
      if (decision === "accept") {
        const roleMatches = roles.filter((role) => norm(role.RoleID) === norm(employee.RoleID));
        if (roleMatches.length !== 1) return reply(409, { error: "The employee's system role could not be uniquely verified." });
        const uid = norm(employee.FirebaseUID);
        if (!uid) return reply(409, { error: "The employee's Firebase account link is missing." });
        const user = await adminAuth.getUser(uid);
        const newClaims = { ...(user.customClaims || {}), department: norm(targetDepartment.DepartmentName), departmentId: norm(targetDepartment.DepartmentID) };
        const employeeRowNumber = employeeSheetRow(employeeRows, norm(employee.EmployeeID));
        if (!employeeRowNumber) return reply(409, { error: "The employee worksheet row could not be uniquely identified." });
        const employeeHeaders = employeeRows[0];
        const originalEmployeeRow = [...employeeRows[employeeRowNumber - 1]];
        const row = [...originalEmployeeRow];
        while (row.length < employeeHeaders.length) row.push("");
        row[employeeHeaders.indexOf("DepartmentID")] = norm(targetDepartment.DepartmentID);
        if (employeeHeaders.includes("UpdatedAt")) row[employeeHeaders.indexOf("UpdatedAt")] = now;
        transferRollback = { uid, user, employeeRowNumber, employeeHeaders, originalEmployeeRow };
        await adminAuth.setCustomUserClaims(uid, newClaims);
        try {
          await updateSheetRow(`'Employees'!A${employeeRowNumber}:${colLetter(employeeHeaders.length)}${employeeRowNumber}`, [row]);
        } catch (error) {
          try {
            await updateSheetRow(`'Employees'!A${employeeRowNumber}:${colLetter(employeeHeaders.length)}${employeeRowNumber}`, [originalEmployeeRow]);
          } catch (rollbackError) {
            console.error("Transfer employee-row rollback failed:", rollbackError.message);
          }
          await adminAuth.setCustomUserClaims(uid, user.customClaims || {});
          throw error;
        }
      }
      try {
        await updateDisciplinarySheetRow(`'${TRANSFER_SHEET}'!A${rowNumber}:R${rowNumber}`, [recordRow(TRANSFER_HEADERS, updated)]);
      } catch (error) {
        if (transferRollback) {
          try {
            await updateSheetRow(
              `'Employees'!A${transferRollback.employeeRowNumber}:${colLetter(transferRollback.employeeHeaders.length)}${transferRollback.employeeRowNumber}`,
              [transferRollback.originalEmployeeRow]
            );
          } catch (rollbackError) {
            console.error("Transfer rollback after request-log failure failed:", rollbackError.message);
          }
          try {
            await adminAuth.setCustomUserClaims(transferRollback.uid, transferRollback.user.customClaims || {});
          } catch (rollbackError) {
            console.error("Transfer claims rollback after request-log failure failed:", rollbackError.message);
          }
        }
        throw error;
      }
      await notify(decision === "accept" ? "Employee Transfer Accepted" : "Employee Transfer Declined",
        `${norm(record.EmployeeName)}'s transfer request was ${decision === "accept" ? "accepted" : "declined"}.`,
        [
          { name: "From", value: norm(record.FromDepartmentName), inline: true },
          { name: "To", value: norm(record.ToDepartmentName), inline: true },
          { name: "Initiated By", value: norm(record.InitiatedByName), inline: true },
          { name: "Updated By", value: requesterName, inline: true },
          { name: "Decision Reason", value: decision === "decline" ? reason : "—" },
        ]);
      return reply(200, { success: true, request: updated });
    }

    if (action === "submit-termination") {
      if (!isDirector && !privileged) return reply(403, { error: "Only Directors, HR, or Executive Office may submit termination requests." });
      const employeeId = norm(body.employeeId);
      const reason = norm(body.reason);
      const attachments = Array.isArray(body.attachedDisciplinaryRecords) ? body.attachedDisciplinaryRecords : [];
      if (!employeeId || !reason || attachments.length === 0 || attachments.length > 3) return reply(400, { error: "Employee, reason, and between one and three attached disciplinary records are required." });
      if (reason.length > 4000) return reply(400, { error: "The termination reason is too long." });
      const employee = employeeFor(employees, employeeId);
      if (!employee || !active(employee.AccountStatus)) return reply(404, { error: "The active employee could not be found." });
      if (!privileged && norm(employee.DepartmentID) !== norm(requester.DepartmentID)) return reply(403, { error: "Directors may only request termination for employees in their own department." });
      const department = departmentFor(departments, employee.DepartmentID);
      if (!department) return reply(409, { error: "The employee's department could not be verified." });
      const data = await readRequestSheet(TERMINATION_SHEET, TERMINATION_HEADERS);
      if (data.records.some((record) => norm(record.EmployeeID) === employeeId && ["pending review", "approved - awaiting execution"].includes(lower(record.Status)))) {
        return reply(409, { error: "An open termination request already exists for this employee." });
      }
      const uploadedAttachments = [];
      try {
        for (const attachment of attachments) {
          uploadedAttachments.push(await uploadTerminationAttachment(attachment));
        }
      } catch (uploadError) {
        return reply(400, { error: uploadError.message || "Unable to store the disciplinary attachments." });
      }
      const request = {
        RequestID: randomUUID(), EmployeeID: employeeId, EmployeeName: fullName(employee),
        EmployeePosition: norm(employee.Position), EmployeeDepartmentID: norm(department.DepartmentID),
        EmployeeDepartmentName: norm(department.DepartmentName), Reason: reason.slice(0, 4000),
        AttachedDisciplinaryRecords: JSON.stringify(uploadedAttachments),
        Status: "Pending Review", InitiatedByEmployeeID: norm(requester.EmployeeID),
        InitiatedByName: requesterName, InitiatedAt: now, ReviewedByEmployeeID: "",
        ReviewedByName: "", ReviewedAt: "", ReviewDecision: "", ReviewReason: "",
        ExecutedByEmployeeID: "", ExecutedByName: "", ExecutedAt: "",
      };
      await appendDisciplinarySheetRow(`'${TERMINATION_SHEET}'!A:T`, recordRow(TERMINATION_HEADERS, request));
      await notify("Termination Request Submitted", `A termination request was submitted for ${request.EmployeeName}.`, [
        { name: "Employee", value: request.EmployeeName, inline: true },
        { name: "Department", value: request.EmployeeDepartmentName, inline: true },
        { name: "Initiated By", value: requesterName, inline: true },
        { name: "Request ID", value: request.RequestID },
      ]);
      return reply(201, { success: true, request });
    }

    if (action === "review-termination") {
      if (!privileged) return reply(403, { error: "Only Human Resources or Executive Office may review termination requests." });
      const requestId = norm(body.requestId);
      const decision = lower(body.decision);
      const reason = norm(body.reason);
      if (!requestId || !["approve", "deny"].includes(decision)) return reply(400, { error: "A request and valid review decision are required." });
      if (decision === "deny" && !reason) return reply(400, { error: "A reason is required to deny a termination request." });
      const data = await readRequestSheet(TERMINATION_SHEET, TERMINATION_HEADERS);
      const found = data.records.map((record, index) => ({ record, rowNumber: index + 2 }))
        .filter((item) => norm(item.record.RequestID) === requestId);
      if (found.length !== 1) return reply(found.length ? 409 : 404, { error: "The termination request could not be uniquely found." });
      const { record, rowNumber } = found[0];
      if (lower(record.Status) !== "pending review") return reply(409, { error: "This termination request has already been reviewed." });
      const updated = { ...record, Status: decision === "approve" ? "Approved - Awaiting Execution" : "Denied",
        ReviewedByEmployeeID: norm(requester.EmployeeID), ReviewedByName: requesterName,
        ReviewedAt: now, ReviewDecision: decision === "approve" ? "Approved" : "Denied",
        ReviewReason: reason.slice(0, 4000) };
      await updateDisciplinarySheetRow(`'${TERMINATION_SHEET}'!A${rowNumber}:T${rowNumber}`, [recordRow(TERMINATION_HEADERS, updated)]);
      await notify(decision === "approve" ? "Termination Request Approved" : "Termination Request Denied",
        `The termination request for ${norm(record.EmployeeName)} was ${decision === "approve" ? "approved and awaits execution" : "denied"}.`,
        [
          { name: "Employee", value: norm(record.EmployeeName), inline: true },
          { name: "Reviewed By", value: requesterName, inline: true },
          { name: "Reason", value: reason || "—" },
        ]);
      return reply(200, { success: true, request: updated });
    }

    if (action === "execute-termination") {
      if (!canExecuteTermination) return reply(403, { error: "Only Human Resource Supervisors, the Human Resource Director, or Executive Office personnel may execute terminations." });
      const requestId = norm(body.requestId);
      if (!requestId) return reply(400, { error: "A termination request ID is required." });
      const data = await readRequestSheet(TERMINATION_SHEET, TERMINATION_HEADERS);
      const found = data.records.map((record, index) => ({ record, rowNumber: index + 2 }))
        .filter((item) => norm(item.record.RequestID) === requestId);
      if (found.length !== 1) return reply(found.length ? 409 : 404, { error: "The termination request could not be uniquely found." });
      const { record, rowNumber } = found[0];
      if (norm(record.Status) !== "Approved - Awaiting Execution" || norm(record.ExecutedAt)) {
        return reply(409, { error: "Only approved, unexecuted termination requests can be executed." });
      }
      const employee = employeeFor(employees, record.EmployeeID);
      if (!employee || !active(employee.AccountStatus)) return reply(409, { error: "The employee is no longer active or could not be found." });
      const uid = norm(employee.FirebaseUID);
      const sheetRowNumber = employeeSheetRow(employeeRows, norm(employee.EmployeeID));
      if (!uid || !sheetRowNumber) return reply(409, { error: "The employee account could not be uniquely verified." });
      const user = await adminAuth.getUser(uid);
      await adminAuth.updateUser(uid, { disabled: true });
      const employeeHeaders = employeeRows[0];
      const originalEmployeeRow = [...employeeRows[sheetRowNumber - 1]];
      const row = [...originalEmployeeRow];
      while (row.length < employeeHeaders.length) row.push("");
      row[employeeHeaders.indexOf("AccountStatus")] = "Inactive";
      if (employeeHeaders.includes("UpdatedAt")) row[employeeHeaders.indexOf("UpdatedAt")] = now;
      try {
        await updateSheetRow(`'Employees'!A${sheetRowNumber}:${colLetter(employeeHeaders.length)}${sheetRowNumber}`, [row]);
      } catch (error) {
        try {
          await updateSheetRow(`'Employees'!A${sheetRowNumber}:${colLetter(employeeHeaders.length)}${sheetRowNumber}`, [originalEmployeeRow]);
        } catch (rollbackError) {
          console.error("Termination employee-row rollback failed:", rollbackError.message);
        }
        await adminAuth.updateUser(uid, { disabled: user.disabled });
        throw error;
      }
      const updated = { ...record, Status: "Executed", ExecutedByEmployeeID: norm(requester.EmployeeID),
        ExecutedByName: requesterName, ExecutedAt: now };
      try {
        await updateDisciplinarySheetRow(`'${TERMINATION_SHEET}'!A${rowNumber}:T${rowNumber}`, [recordRow(TERMINATION_HEADERS, updated)]);
      } catch (error) {
        try {
          await updateSheetRow(`'Employees'!A${sheetRowNumber}:${colLetter(employeeHeaders.length)}${sheetRowNumber}`, [originalEmployeeRow]);
        } catch (rollbackError) {
          console.error("Termination rollback after request-log failure failed:", rollbackError.message);
        }
        try {
          await adminAuth.updateUser(uid, { disabled: user.disabled });
        } catch (rollbackError) {
          console.error("Termination Firebase rollback after request-log failure failed:", rollbackError.message);
        }
        throw error;
      }
      await notify("Employee Termination Executed", `${norm(record.EmployeeName)}'s employment termination was executed.`, [
        { name: "Employee", value: norm(record.EmployeeName), inline: true },
        { name: "Executed By", value: requesterName, inline: true },
        { name: "Approved By", value: norm(record.ReviewedByName), inline: true },
        { name: "Request ID", value: requestId },
      ]);
      return reply(200, { success: true, request: updated });
    }

    return reply(400, { error: "Unknown personnel request action." });
  } catch (error) {
    console.error("Personnel request processing failed:", error.message);
    if (["auth/id-token-expired", "auth/invalid-id-token", "auth/id-token-revoked"].includes(error.code)) {
      return reply(401, { error: "Your session is invalid or expired. Please sign in again." });
    }
    return reply(error.statusCode || 500, { error: error.statusCode ? error.message : "Unable to process the personnel request." });
  }
};
