
import { getSheetRows } from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function isActive(value) {
  const normalized = String(value ?? "").trim().toLowerCase();

  return ["true", "active", "yes", "1"].includes(normalized);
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
      success: false,
      message: "Method not allowed.",
    });
  }

  try {
    const rows = await getSheetRows("'Departments'!A1:E");

    if (!rows || rows.length < 2) {
      return response(200, {
        success: true,
        departments: [],
      });
    }

    const columnHeaders = rows[0].map((header) =>
      String(header ?? "").trim().toLowerCase()
    );

    const departmentIdIndex = columnHeaders.indexOf("departmentid");
    const departmentNameIndex = columnHeaders.indexOf("departmentname");
    const isActiveIndex = columnHeaders.indexOf("isactive");

    if (
      departmentIdIndex === -1 ||
      departmentNameIndex === -1 ||
      isActiveIndex === -1
    ) {
      console.error("Departments worksheet is missing required headers.");

      return response(500, {
        success: false,
        message: "Unable to load application departments.",
      });
    }

    const departmentRows = rows
      .slice(1)
      .filter((row) => isActive(row[isActiveIndex]))
      .map((row) => ({
        departmentId: String(row[departmentIdIndex] ?? "").trim(),
        departmentName: String(row[departmentNameIndex] ?? "").trim(),
      }))
      .filter(
        (department) =>
          department.departmentId && department.departmentName
      );

    const departmentIdCounts = new Map();

    for (const department of departmentRows) {
      departmentIdCounts.set(
        department.departmentId,
        (departmentIdCounts.get(department.departmentId) || 0) + 1
      );
    }

    // Do not offer ambiguous department IDs in the public application form.
    const departments = departmentRows
      .filter(
        (department) =>
          departmentIdCounts.get(department.departmentId) === 1
      )
      .sort((a, b) =>
        a.departmentName.localeCompare(b.departmentName)
      );

    return response(200, {
      success: true,
      departments,
    });
  } catch (error) {
    console.error("Get application departments error:", error);

    return response(500, {
      success: false,
      message: "Unable to load application departments.",
    });
  }
};
