
import { google } from "googleapis";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";

const APPLICATIONS_FOLDER_NAME =
  "Royal Pixel Management Group - Applications";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

function getDriveClient() {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Google Drive OAuth environment variables are missing."
    );
  }

  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    "https://developers.google.com/oauthplayground"
  );

  oauth2Client.setCredentials({
    refresh_token: refreshToken,
  });

  return google.drive({
    version: "v3",
    auth: oauth2Client,
  });
}

async function getApplicationsFolder(drive) {
  const result = await drive.files.list({
    q:
      "name = '" +
      APPLICATIONS_FOLDER_NAME +
      "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    fields: "files(id, name)",
    pageSize: 10,
  });

  const existingFolder = result.data.files?.[0];

  if (existingFolder?.id) {
    return existingFolder.id;
  }

  const folder = await drive.files.create({
    requestBody: {
      name: APPLICATIONS_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    },
    fields: "id, name",
  });

  if (!folder.data.id) {
    throw new Error(
      "Unable to create the applications folder in Google Drive."
    );
  }

  return folder.data.id;
}

export async function uploadApplicantDocument({
  fileName,
  mimeType,
  base64Data,
}) {
  if (!fileName || !mimeType || !base64Data) {
    throw new Error(
      "File name, file type, and file contents are required."
    );
  }

  let cleanBase64 = String(base64Data).trim();
  let detectedMimeType = mimeType;

  if (cleanBase64.startsWith("data:")) {
    const match = cleanBase64.match(
      /^data:([^;]+);base64,(.+)$/s
    );

    if (!match) {
      throw new Error("Invalid uploaded file data.");
    }

    detectedMimeType = match[1];
    cleanBase64 = match[2];
  }

  if (!ALLOWED_MIME_TYPES.has(detectedMimeType)) {
    throw new Error(
      "Only PDF, DOC, DOCX, and TXT files are accepted."
    );
  }

  cleanBase64 = cleanBase64.replace(/\s/g, "");

  if (
    !cleanBase64 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64)
  ) {
    throw new Error("Invalid uploaded file data.");
  }

  const fileBuffer = Buffer.from(cleanBase64, "base64");

  if (!fileBuffer.length) {
    throw new Error("The uploaded file is empty.");
  }

  if (fileBuffer.length > MAX_FILE_SIZE) {
    throw new Error(
      "The uploaded file cannot exceed 5 MB."
    );
  }

  const safeFileName = String(fileName)
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim()
    .slice(0, 150);

  const drive = getDriveClient();

  const folderId = await getApplicationsFolder(drive);

  const uniqueFileName =
    `${randomUUID()}-${safeFileName}`;

  const result = await drive.files.create({
    requestBody: {
      name: uniqueFileName,
      parents: [folderId],
    },
    media: {
      mimeType: detectedMimeType,
      body: Readable.from(fileBuffer),
    },
    fields: "id, name, mimeType, webViewLink",
  });

  if (!result.data.id) {
    throw new Error(
      "Google Drive did not return an uploaded file ID."
    );
  }

  return {
    fileId: result.data.id,
    fileName: result.data.name,
    mimeType: result.data.mimeType,
    webViewLink: result.data.webViewLink || "",
  };
}
