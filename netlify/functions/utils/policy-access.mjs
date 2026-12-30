import { adminAuth } from "./firebase-admin.mjs";
import { getSheetRows } from "./google-sheets.mjs";

const EXECUTIVE_DEPARTMENT_ID = "Executive_Office";
const HR_DEPARTMENT_ID = "Human_Resources";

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
  return ["active", "true", "yes", "1"].includes(normalize(status).toLowerCase());
}

export async function authorizePolicyRequest(event) {
  const authorization = event.headers?.authorization || event.headers?.Authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) {
    return { ok: false, statusCode: 401, error: "Authentication required." };
  }

  let decodedToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token, true);
  } catch {
    return { ok: false, statusCode: 401, error: "Your session is invalid or expired. Please sign in again." };
  }

  const [employeeRows, departmentRows, roleRows] = await Promise.all([
    getSheetRows("'Employees'!A1:O"),
    getSheetRows("'Departments'!A1:E"),
    getSheetRows("'Roles'!A1:E"),
  ]);
  const employees = rowsToObjects(employeeRows);
  const departments = rowsToObjects(departmentRows);
  const roles = rowsToObjects(roleRows);

  const matches = employees.filter((employee) => normalize(employee.FirebaseUID) === decodedToken.uid);
  if (matches.length !== 1) {
    return { ok: false, statusCode: 403, error: "Your account could not be uniquely matched to an employee record." };
  }

  const employee = matches[0];
  if (!isActive(employee.AccountStatus)) {
    return { ok: false, statusCode: 403, error: "Your employee account is not active." };
  }

  const employeeId = normalize(employee.EmployeeID);
  if (!employeeId || employees.filter((item) => normalize(item.EmployeeID) === employeeId).length !== 1) {
    return { ok: false, statusCode: 403, error: "Your employee ID could not be uniquely verified." };
  }

  const departmentId = normalize(employee.DepartmentID);
  const roleId = normalize(employee.RoleID);
  const departmentMatches = departments.filter((item) => normalize(item.DepartmentID) === departmentId);
  const roleMatches = roles.filter((item) => normalize(item.RoleID) === roleId);
  if (!departmentId || departmentMatches.length !== 1 || !roleId || roleMatches.length !== 1) {
    return { ok: false, statusCode: 403, error: "Your current role and department could not be uniquely verified." };
  }

  const departmentName = normalize(departmentMatches[0].DepartmentName).toLowerCase();
  const canViewConfidential =
    departmentId === EXECUTIVE_DEPARTMENT_ID ||
    departmentId === HR_DEPARTMENT_ID ||
    departmentName === "executive office" ||
    departmentName === "human resources";

  return { ok: true, canViewConfidential };
}

export function policyAuthError(authResult, headers) {
  return {
    statusCode: authResult.statusCode || 403,
    headers,
    body: JSON.stringify({ success: false, error: authResult.error || "Access denied." }),
  };
}
