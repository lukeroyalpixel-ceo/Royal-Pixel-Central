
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

function isActive(value) {
  return ["true", "yes", "1", "active"].includes(
    String(value ?? "").trim().toLowerCase()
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

  if (event.httpMethod !== "GET") {
    return response(405, {
      error: "Method not allowed.",
    });
  }

  try {
    const authorization =
      event.headers?.authorization ||
      event.headers?.Authorization ||
      "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return response(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);

    if (decodedToken.role !== "Administrator") {
      return response(403, {
        error: "Administrator access required.",
      });
    }

    const [departmentRows, roleRows] = await Promise.all([
      getSheetRows("'Departments'!A1:E"),
      getSheetRows("'Roles'!A1:E"),
    ]);

    if (!departmentRows.length || !roleRows.length) {
      return response(500, {
        error: "Department or role worksheet headers are missing.",
      });
    }

    const departmentHeaders = departmentRows[0];
    const roleHeaders = roleRows[0];

    const departmentIndex = {
      id: departmentHeaders.indexOf("DepartmentID"),
      name: departmentHeaders.indexOf("DepartmentName"),
      active: departmentHeaders.indexOf("IsActive"),
    };

    const roleIndex = {
      id: roleHeaders.indexOf("RoleID"),
      name: roleHeaders.indexOf("RoleName"),
      active: roleHeaders.indexOf("IsActive"),
    };

    if (
      Object.values(departmentIndex).some((index) => index === -1) ||
      Object.values(roleIndex).some((index) => index === -1)
    ) {
      return response(500, {
        error: "Department or role worksheet columns are incorrect.",
      });
    }

    const departments = departmentRows.slice(1)
      .filter((row) => isActive(row[departmentIndex.active]))
      .map((row) => ({
        id: String(row[departmentIndex.id] ?? "").trim(),
        name: String(row[departmentIndex.name] ?? "").trim(),
      }))
      .filter((item) => item.id && item.name);

    const roles = roleRows.slice(1)
      .filter((row) => isActive(row[roleIndex.active]))
      .map((row) => ({
        id: String(row[roleIndex.id] ?? "").trim(),
        name: String(row[roleIndex.name] ?? "").trim(),
      }))
      .filter((item) => item.id && item.name);

    return response(200, {
      success: true,
      departments,
      roles,
    });
  } catch (error) {
    console.error("Employee options retrieval failed:", error);

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return response(401, {
        error: "Your session is invalid or expired.",
      });
    }

    return response(500, {
      error: "Unable to retrieve departments and roles.",
    });
  }
};
