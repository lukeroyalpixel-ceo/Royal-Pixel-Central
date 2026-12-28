
import { adminAuth } from "./utils/firebase-admin.mjs";
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function rowsToObjects(rows) {
  if (!rows || rows.length < 2) return [];

  const columns = rows[0];

  return rows.slice(1).map((row) => {
    const record = {};

    columns.forEach((column, index) => {
      record[column] = row[index] ?? "";
    });

    return record;
  });
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers,
      body: "",
    };
  }

  if (event.httpMethod !== "GET") {
    return jsonResponse(405, {
      error: "Method not allowed.",
    });
  }

  try {
    const authorization = event.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return jsonResponse(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);

    if (decodedToken.role !== "Administrator") {
      return jsonResponse(403, {
        error: "Administrator access required.",
      });
    }

    const [employeeRows, departmentRows, roleRows] =
      await Promise.all([
        getSheetRows("'Employees'!A1:N"),
        getSheetRows("'Departments'!A1:E"),
        getSheetRows("'Roles'!A1:E"),
      ]);

    const employees = rowsToObjects(employeeRows);
    const departments = rowsToObjects(departmentRows);
    const roles = rowsToObjects(roleRows);

    const departmentMap = new Map(
      departments.map((department) => [
        department.DepartmentID,
        department.DepartmentName,
      ])
    );

    const roleMap = new Map(
      roles.map((role) => [
        role.RoleID,
        role.RoleName,
      ])
    );

    const directory = employees.map((employee) => ({
      employeeId: employee.EmployeeID,
      username: employee.Username,
      firstName: employee.FirstName,
      lastName: employee.LastName,
      fullName: [employee.FirstName, employee.LastName]
        .filter(Boolean)
        .join(" "),
      position: employee.Position,
      departmentId: employee.DepartmentID,
      department:
        departmentMap.get(employee.DepartmentID) || "Unassigned",
      roleId: employee.RoleID,
      role: roleMap.get(employee.RoleID) || "Unassigned",
      accountStatus: employee.AccountStatus,
      createdAt: employee.CreatedAt,
      lastLogin: employee.LastLogin,
    }));

    return jsonResponse(200, {
      success: true,
      employees: directory,
    });
  } catch (error) {
    console.error("Get employees error:", error);

    return jsonResponse(500, {
      error: "Unable to retrieve employee records.",
    });
  }
};
