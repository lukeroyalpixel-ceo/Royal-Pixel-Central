
import { randomUUID } from "node:crypto";

import {
  getSheetRows,
  appendSheetRow,
} from "./utils/google-sheets.mjs";

import {
  uploadApplicantDocument,
  deleteApplicantDocument,
} from "./utils/google-drive.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_AGE_GROUPS = [
  "13-16",
  "17-18",
  "19-20",
  "21+",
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

function rowsToObjects(rows) {
  if (!Array.isArray(rows) || rows.length < 2) {
    return [];
  }

  const columnHeaders = rows[0].map(normalize);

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

function isDepartmentActive(value) {
  return [
    "true",
    "active",
    "yes",
    "1",
  ].includes(normalize(value).toLowerCase());
}

async function sendDiscordNotification(application) {
  const webhookUrl =
    process.env.DISCORD_APPLICATION_WEBHOOK_URL;

  if (!webhookUrl) {
    console.warn(
      "Discord application webhook is not configured."
    );

    return false;
  }

  const payload = {
    content: "<@&1584740955746082947>",
    embeds: [
      {
        title: "📩 New Employment Application",
        description:
          "A new employment application has been submitted to **Royal Pixel Management Group LLC**.\n\nPlease review the application through Royal Pixel Central.",
        color: 0x8c001c,
        fields: [
          {
            name: "👤 Applicant",
            value: application.applicantName,
            inline: true,
          },
          {
            name: "🏢 Department",
            value: application.departmentName,
            inline: true,
          },
          {
            name: "📋 Application Status",
            value: "Pending",
            inline: true,
          },
          {
            name: "🆔 Application ID",
            value: `\`${application.applicationId}\``,
            inline: false,
          },
        ],
        footer: {
          text: "Royal Pixel Management Group LLC | Recruitment Division",
        },
        timestamp: new Date().toISOString(),
      },
    ],
    allowed_mentions: {
      roles: ["1584740955746082947"],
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
        "Discord notification failed:",
        discordResponse.status,
        await discordResponse.text()
      );

      return false;
    }

    return true;
  } catch (error) {
    console.error(
      "Discord notification error:",
      error
    );

    return false;
  }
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
    let requestData;

    try {
      requestData = JSON.parse(event.body || "{}");
    } catch {
      return response(400, {
        success: false,
        error: "Invalid application data.",
      });
    }

    if (
      !requestData ||
      typeof requestData !== "object" ||
      Array.isArray(requestData)
    ) {
      return response(400, {
        success: false,
        error: "Application data must be a valid object.",
      });
    }

    const applicantName = normalize(
      requestData.fullName
    );

    const ageGroup = normalize(
      requestData.ageGroup
    );

    const emailAddress = normalize(
      requestData.emailAddress
    ).toLowerCase();

    const departmentId = normalize(
      requestData.departmentId
    );

    const whyJoin = normalize(
      requestData.whyJoin
    );

    const additionalInformation = normalize(
      requestData.additionalInformation
    );

    const attachment = requestData.attachment || {};

    if (
      !applicantName ||
      !ageGroup ||
      !emailAddress ||
      !departmentId ||
      !whyJoin ||
      !additionalInformation ||
      !attachment.fileName ||
      !attachment.mimeType ||
      !attachment.base64Data
    ) {
      return response(400, {
        success: false,
        error: "All application fields and an attachment are required.",
      });
    }

    if (applicantName.length > 150) {
      return response(400, {
        success: false,
        error: "Full name cannot exceed 150 characters.",
      });
    }

    if (!ALLOWED_AGE_GROUPS.includes(ageGroup)) {
      return response(400, {
        success: false,
        error: "Please select a valid age group.",
      });
    }

    if (
      emailAddress.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)
    ) {
      return response(400, {
        success: false,
        error: "Please provide a valid email address.",
      });
    }

    if (
      whyJoin.length > 5000 ||
      additionalInformation.length > 5000
    ) {
      return response(400, {
        success: false,
        error: "Application responses cannot exceed 5,000 characters.",
      });
    }

    const encodedFileSize =
      Buffer.byteLength(
        String(attachment.base64Data),
        "utf8"
      );

    if (encodedFileSize > 7 * 1024 * 1024) {
      return response(400, {
        success: false,
        error: "The attachment is too large.",
      });
    }

    const departmentRows = await getSheetRows(
      "'Departments'!A1:E"
    );

    const departments = rowsToObjects(
      departmentRows
    );

    const departmentMatches = departments.filter(
      (item) =>
        normalize(item.DepartmentID) === departmentId
    );

    if (departmentMatches.length !== 1) {
      return response(400, {
        success: false,
        error:
          departmentMatches.length > 1
            ? "The selected department is ambiguous. Please contact the organization."
            : "The selected department could not be found.",
      });
    }

    const department = departmentMatches[0];

    if (!isDepartmentActive(department.IsActive)) {
      return response(400, {
        success: false,
        error: "The selected department is not accepting applications.",
      });
    }

    const departmentName = normalize(
      department.DepartmentName
    );

    if (!departmentName) {
      return response(400, {
        success: false,
        error: "The selected department is invalid.",
      });
    }

    // Upload the applicant's document to private Google Drive storage.
    const uploadedDocument = await uploadApplicantDocument({
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      base64Data: attachment.base64Data,
    });

    const applicationId = randomUUID();
    const submittedAt = new Date().toISOString();

    // Applications worksheet columns A:S.
    const applicationRow = [
      applicationId,                    // A: ApplicationID
      applicantName,                    // B: ApplicantName
      "",                               // C: ApplicantUsername
      departmentName,                   // D: PositionAppliedFor
      departmentId,                     // E: DepartmentID
      "Pending",                         // F: Status
      submittedAt,                       // G: SubmittedAt
      "",                               // H: ReviewedAt
      "",                               // I: ReviewNotes
      "",                               // J: ReviewedBy
      "Application Received",            // K: InterviewStage
      "",                               // L: InterviewDate
      "",                               // M: AssignedInterviewer
      "",                               // N: InterviewNotes
      ageGroup,                          // O: AgeGroup
      emailAddress,                      // P: EmailAddress
      whyJoin,                           // Q: WhyJoin
      uploadedDocument.webViewLink ||
        `https://drive.google.com/file/d/${uploadedDocument.fileId}/view`,
                                         // R: ResumeOrReferencesURL
      additionalInformation,             // S: AdditionalInformation
    ];

    try {
      await appendSheetRow(
        "'Applications'!A:S",
        applicationRow
      );
    } catch (sheetError) {
      // A Sheets request can time out after Google has already saved the row.
      // Check for the application ID before deleting its uploaded document.
      let applicationWasSaved = false;
      let saveOutcomeVerified = false;

      try {
        const applicationIdRows = await getSheetRows(
          "'Applications'!A:A"
        );
        applicationWasSaved = applicationIdRows
          .slice(1)
          .some((row) => normalize(row[0]) === applicationId);
        saveOutcomeVerified = true;
      } catch (verificationError) {
        console.error(
          "Unable to verify application spreadsheet save outcome; retaining uploaded document:",
          verificationError
        );
      }

      if (saveOutcomeVerified && !applicationWasSaved) {
        try {
          await deleteApplicantDocument(uploadedDocument.fileId);
        } catch (cleanupError) {
          console.error(
            "Unable to remove applicant document after spreadsheet failure:",
            cleanupError
          );
        }

        throw sheetError;
      }

      if (applicationWasSaved) {
        console.warn(
          "Application row was saved despite the spreadsheet request error; continuing:",
          applicationId
        );
      } else {
        // If verification itself failed, retain the uploaded document and
        // report the original error rather than risk an orphaned file.
        throw sheetError;
      }
    }

    const notificationSent =
      await sendDiscordNotification({
        applicationId,
        applicantName,
        departmentName,
      });

    return response(200, {
      success: true,
      message: "Your application has been submitted successfully.",
      applicationId,
      status: "Pending",
      notificationSent,
    });
  } catch (error) {
    console.error(
      "Submit application failed:",
      error
    );

    return response(500, {
      success: false,
      error:
        "Unable to submit your application. Please try again later.",
    });
  }
}
