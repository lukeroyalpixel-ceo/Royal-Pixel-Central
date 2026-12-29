
import { randomUUID } from "node:crypto";

import { adminAuth } from "./utils/firebase-admin.mjs";

import {
  getSheetRows,
  appendSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const DISCORD_NOTIFICATION_ROLE_IDS = [
  "1584737311005081800",
  "1584736851288268891",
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

function truncate(value, maxLength = 1024) {
  const text = normalize(value);

  if (text.length <= maxLength) {
    return text || "Not provided";
  }

  return `${text.slice(0, maxLength - 3)}...`;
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

async function getEmployeeDepartment(employee) {
  const existingDepartment =
    normalize(employee.DepartmentName) ||
    normalize(employee.Department);

  if (existingDepartment) {
    return existingDepartment;
  }

  const departmentId = normalize(employee.DepartmentID);

  if (!departmentId) {
    return "Not specified";
  }

  try {
    const departmentRows = await getSheetRows(
      "'Departments'!A1:E"
    );

    const departments = rowsToObjects(departmentRows);

    const matchingDepartments = departments.filter(
      (item) =>
        normalize(item.DepartmentID) === departmentId
    );

    if (matchingDepartments.length !== 1) {
      return "Not specified";
    }

    return normalize(matchingDepartments[0].DepartmentName) ||
      "Not specified";
  } catch (error) {
    console.error(
      "Unable to retrieve employee department for Discord notification:",
      error
    );

    return "Not specified";
  }
}

async function sendDiscordNotification(request) {
  const webhookUrl =
    process.env.DISCORD_APPLICATION_WEBHOOK_URL;

  if (!webhookUrl) {
    console.warn(
      "Discord notification webhook is not configured."
    );

    return false;
  }

  const payload = {
    content: DISCORD_NOTIFICATION_ROLE_IDS
  .map((roleId) => `<@&${roleId}>`)
  .join(" "),
    embeds: [
      {
        title: "📨 New Employee Request",
        description:
          "A new employee request has been submitted to **Royal Pixel Management Group LLC**.\n\nPlease review the submission through Royal Pixel Central.",
        color: 0x8c001c,
        fields: [
          {
            name: "👤 Employee",
            value: truncate(request.employeeName, 256),
            inline: true,
          },
          {
            name: "🏢 Department",
            value: truncate(request.department, 256),
            inline: true,
          },
          {
            name: "📋 Request Type",
            value: truncate(request.requestType, 256),
            inline: true,
          },
          {
            name: "📝 Subject",
            value: truncate(request.subject, 256),
            inline: false,
          },
          {
            name: "📄 Description",
            value: truncate(request.description),
            inline: false,
          },
          {
            name: "📌 Request Status",
            value: "Pending",
            inline: true,
          },
          {
            name: "🆔 Request ID",
            value: `\`${request.requestId}\``,
            inline: false,
          },
        ],
        footer: {
          text: "Royal Pixel Management Group LLC | Employee Services",
        },
        timestamp: request.submittedAt,
      },
    ],
    allowed_mentions: {
      roles: DISCORD_NOTIFICATION_ROLE_IDS,
    },
  };

  try {
    const discordResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!discordResponse.ok) {
      console.error(
        "Discord request notification failed:",
        discordResponse.status,
        await discordResponse.text()
      );

      return false;
    }

    return true;
  } catch (error) {
    console.error(
      "Discord request notification error:",
      error
    );

    return false;
  }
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

    // Parse the submitted form.
    let body;

    try {
      const rawBody = event.isBase64Encoded
        ? Buffer.from(event.body || "", "base64").toString("utf8")
        : event.body || "{}";

      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, {
        success: false,
        error: "Invalid request data.",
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

    const requestType = normalize(body.requestType);
    const subject = normalize(body.subject);
    const description = normalize(body.description);

    // Validate required form fields.
    if (!requestType || !subject || !description) {
      return jsonResponse(400, {
        success: false,
        error: "Request type, subject, and description are required.",
      });
    }

    if (requestType.length > 80) {
      return jsonResponse(400, {
        success: false,
        error: "Request type is too long.",
      });
    }

    if (subject.length > 150) {
      return jsonResponse(400, {
        success: false,
        error: "Subject cannot exceed 150 characters.",
      });
    }

    if (description.length > 5000) {
      return jsonResponse(400, {
        success: false,
        error: "Description cannot exceed 5,000 characters.",
      });
    }

    // Retrieve employee records.
    const employeeRows = await getSheetRows("'Employees'!A1:O");

    if (!employeeRows.length) {
      return jsonResponse(500, {
        success: false,
        error: "Employee records could not be loaded.",
      });
    }

    const employees = rowsToObjects(employeeRows);

    // Match the authenticated Firebase account to one employee.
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

    if (!isActive(employee.AccountStatus)) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee account is not active.",
      });
    }

    const employeeId = normalize(employee.EmployeeID);

    if (!employeeId) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee record is missing an Employee ID.",
      });
    }

    const employeeIdMatches = employees.filter(
      (item) => normalize(item.EmployeeID) === employeeId
    );

    if (employeeIdMatches.length !== 1) {
      return jsonResponse(403, {
        success: false,
        error: "Your employee ID could not be uniquely verified.",
      });
    }

    const employeeName =
      normalize(employee.FullName) ||
      normalize(employee.Name) ||
      normalize(employee.Username) ||
      decodedToken.email ||
      "Unknown employee";

    const department = await getEmployeeDepartment(employee);

    // Generate request information on the server.
    const requestId = `REQ-${randomUUID()}`;
    const submittedAt = new Date().toISOString();

    // Save the request using the Requests worksheet structure A:J.
    try {
      await appendSheetRow("'Requests'!A:J", [
        requestId,       // A: RequestID
        employeeId,      // B: EmployeeID
        requestType,     // C: RequestType
        subject,         // D: Subject
        description,     // E: Description
        "Pending",       // F: Status
        submittedAt,     // G: SubmittedAt
        "",              // H: ReviewedAt
        "",              // I: ReviewedBy
        "",              // J: ReviewNotes
      ]);
    } catch (appendError) {
      // Google Sheets may commit an append even if the client receives a
      // timeout. Verify the generated request ID before reporting failure.
      try {
        const savedRequestRows = await getSheetRows("'Requests'!A:A");
        const requestWasSaved = savedRequestRows
          .slice(1)
          .some((row) => normalize(row[0]) === requestId);

        if (!requestWasSaved) {
          throw appendError;
        }

        console.warn(
          "Request row was saved despite the spreadsheet request error; continuing:",
          requestId
        );
      } catch (verificationError) {
        if (verificationError === appendError) {
          throw appendError;
        }

        console.error(
          "Unable to verify request spreadsheet save outcome:",
          verificationError.message
        );

        throw appendError;
      }
    }

    // Send Discord notification after the request is saved.
    const notificationSent = await sendDiscordNotification({
      requestId,
      employeeName,
      department,
      requestType,
      subject,
      description,
      submittedAt,
    });

    return jsonResponse(201, {
      success: true,
      message: "Your request was submitted successfully.",
      request: {
        requestId,
        requestType,
        subject,
        description,
        status: "Pending",
        submittedAt,
      },
      notificationSent,
    });
  } catch (error) {
    console.error("Submit request error:", error);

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
      error: "Unable to submit your request. Please try again.",
    });
  }
};
