import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows, updateSheetRow } from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(statusCode, data) {
  return { statusCode, headers, body: JSON.stringify(data) };
}
function norm(value) { return String(value ?? "").trim(); }
function lower(value) { return norm(value).toLowerCase(); }
function objects(rows) {
  if (!rows || rows.length < 2) return [];
  return rows.slice(1).map((row) => Object.fromEntries(
    rows[0].map((header, index) => [norm(header), row[index] ?? ""])
  ));
}
function columnLetter(number) {
  let result = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor(number / 26);
  }
  return result;
}
export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return response(405, { error: "Method not allowed." });

  try {
    const authorization = event.headers?.authorization || event.headers?.Authorization || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return response(401, { error: "Authentication required." });
    const decoded = await adminAuth.verifyIdToken(token, true);

    const [employeeRows, departmentRows, roleRows] = await Promise.all([
      getSheetRows("'Employees'!A1:Z"),
      getSheetRows("'Departments'!A1:Z"),
      getSheetRows("'Roles'!A1:E"),
    ]);
    if (!employeeRows.length || !departmentRows.length || !roleRows.length) {
      return response(500, { error: "Required worksheet headers could not be loaded." });
    }

    const employees = objects(employeeRows);
    const departments = objects(departmentRows);
    const roles = objects(roleRows);
    const requesters = employees.filter((item) => norm(item.FirebaseUID) === decoded.uid);
    if (requesters.length !== 1 || lower(requesters[0].AccountStatus) !== "active") {
      return response(403, { error: "Your active employee record could not be verified." });
    }
    const requester = requesters[0];
    const requesterDepartments = departments.filter((item) => norm(item.DepartmentID) === norm(requester.DepartmentID));
    const requesterRoles = roles.filter((item) => norm(item.RoleID) === norm(requester.RoleID));
    if (requesterDepartments.length !== 1 || requesterRoles.length !== 1) {
      return response(403, { error: "Your current department and role could not be uniquely verified." });
    }
    const requesterDepartmentName = lower(requesterDepartments[0].DepartmentName);
    const requesterRoleName = lower(requesterRoles[0].RoleName);
    const isAdministrator = requesterRoleName === "administrator";
    const isExecutiveOffice = norm(requester.DepartmentID) === "Executive_Office" || requesterDepartmentName === "executive office";
    const isHumanResources = norm(requester.DepartmentID) === "Human_Resources" || requesterDepartmentName === "human resources";

    let body;
    try { body = JSON.parse(event.body || "{}"); }
    catch { return response(400, { error: "Invalid request body." }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return response(400, { error: "Request body must be an object." });
    }

    const action = norm(body.action);
    const departmentId = norm(body.departmentId);
    const departmentMatches = departments.filter((item) => norm(item.DepartmentID) === departmentId);
    if (!departmentId || departmentMatches.length !== 1) {
      return response(404, { error: "The department could not be uniquely found." });
    }
    const department = departmentMatches[0];
    const departmentIndex = departmentRows[0].indexOf("DepartmentID");
    const departmentRowIndexes = [];
    departmentRows.slice(1).forEach((row, index) => {
      if (norm(row[departmentIndex]) === departmentId) departmentRowIndexes.push(index + 2);
    });
    if (departmentRowIndexes.length !== 1) {
      return response(409, { error: "The department worksheet row is ambiguous." });
    }
    const sheetRowNumber = departmentRowIndexes[0];

    if (action === "update-details") {
      if (!isAdministrator && !isExecutiveOffice) {
        return response(403, { error: "Only Executive Office may edit department names and descriptions." });
      }
      const departmentName = norm(body.departmentName);
      const description = norm(body.description);
      const isActive = body.isActive === true || lower(body.isActive) === "true";
      if (!departmentName || departmentName.length > 150 || description.length > 2000) {
        return response(400, { error: "A valid department name and description are required." });
      }
      const duplicateName = departments.some((item) =>
        norm(item.DepartmentID) !== departmentId && lower(item.DepartmentName) === lower(departmentName)
      );
      if (duplicateName) return response(409, { error: "Another department already uses that name." });
      const row = [...departmentRows[sheetRowNumber - 1]];
      while (row.length < departmentRows[0].length) row.push("");
      const nameIndex = departmentRows[0].indexOf("DepartmentName");
      const descriptionIndex = departmentRows[0].indexOf("Description");
      const activeIndex = departmentRows[0].indexOf("IsActive");
      if (nameIndex < 0 || descriptionIndex < 0 || activeIndex < 0) {
        return response(409, { error: "The Departments worksheet must include DepartmentName and Description columns." });
      }
      row[nameIndex] = departmentName;
      row[descriptionIndex] = description;
      row[activeIndex] = isActive ? "TRUE" : "FALSE";
      await updateSheetRow(`'Departments'!A${sheetRowNumber}:${columnLetter(departmentRows[0].length)}${sheetRowNumber}`, [row]);
      return response(200, { success: true, message: "Department details updated successfully." });
    }

    if (action === "change-head") {
      if (!isAdministrator && !isExecutiveOffice && !isHumanResources) {
        return response(403, { error: "Human Resources or Executive Office access is required to change department heads." });
      }
      const employeeId = norm(body.employeeId);
      const targetMatches = employees.filter((item) =>
        norm(item.EmployeeID) === employeeId && lower(item.AccountStatus) === "active" &&
        norm(item.DepartmentID) === departmentId
      );
      if (!employeeId || targetMatches.length !== 1) {
        return response(400, { error: "Select one active employee assigned to this department." });
      }
      const targetRoleMatches = roles.filter((role) => norm(role.RoleID) === norm(targetMatches[0].RoleID));
      const isDirector = lower(targetMatches[0].Position) === "director" ||
        (targetRoleMatches.length === 1 && lower(targetRoleMatches[0].RoleName) === "director");
      if (!isDirector) {
        return response(400, { error: "The selected department head must have the Director position or system role." });
      }

      const headersRow = [...departmentRows[0]];
      let headIndex = headersRow.indexOf("DepartmentHeadEmployeeID");
      if (headIndex < 0) {
        // Google Sheets omits trailing empty cells from values.get, so append
        // the new schema field after the final defined department column.
        headIndex = headersRow.length;
        headersRow.push("DepartmentHeadEmployeeID");
        await updateSheetRow(`'Departments'!A1:${columnLetter(headersRow.length)}1`, [headersRow]);
      }
      const row = [...departmentRows[sheetRowNumber - 1]];
      while (row.length < headersRow.length) row.push("");
      row[headIndex] = employeeId;
      await updateSheetRow(`'Departments'!A${sheetRowNumber}:${columnLetter(headersRow.length)}${sheetRowNumber}`, [row]);
      return response(200, { success: true, message: "Department head updated successfully." });
    }

    return response(400, { error: "Unknown department update action." });
  } catch (error) {
    if (["auth/id-token-expired", "auth/invalid-id-token", "auth/id-token-revoked"].includes(error.code)) {
      return response(401, { error: "Your session is invalid or expired. Please sign in again." });
    }
    console.error("Department update failed:", error.message);
    return response(500, { error: "Unable to update department information." });
  }
};
