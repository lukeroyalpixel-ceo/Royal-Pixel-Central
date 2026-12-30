
import { google } from "googleapis";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";

const APPLICATIONS_FOLDER_NAME =
  "Royal Pixel Management Group - Applications";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const MIME_BY_EXTENSION = new Map([
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  [".txt", "text/plain"],
]);

const DOC_BINARY_SIGNATURE = Buffer.from([
  0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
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

  const matchingFolders = result.data.files || [];

  if (matchingFolders.length > 1) {
    throw new Error(
      "Multiple applications folders were found in Google Drive. Resolve the duplicate folders before accepting applications."
    );
  }

  const existingFolder = matchingFolders[0];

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

  const safeFileName = String(fileName)
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim()
    .slice(0, 150);

  const extension = safeFileName
    .slice(safeFileName.lastIndexOf("."))
    .toLowerCase();

  const expectedMimeType = MIME_BY_EXTENSION.get(extension);

  if (
    !expectedMimeType ||
    expectedMimeType !== detectedMimeType
  ) {
    throw new Error(
      "The uploaded file name and file type do not match. Please upload a PDF, DOC, DOCX, or TXT file."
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

  // Verify file signatures instead of relying only on browser-supplied MIME
  // metadata, which can be forged by a public form submission.
  if (detectedMimeType === "application/pdf") {
    const headerWindow = fileBuffer.subarray(0, Math.min(fileBuffer.length, 1024));

    if (!headerWindow.includes(Buffer.from("%PDF-"))) {
      throw new Error("The uploaded file is not a valid PDF document.");
    }
  } else if (detectedMimeType === "application/msword") {
    if (
      fileBuffer.length < DOC_BINARY_SIGNATURE.length ||
      !fileBuffer.subarray(0, DOC_BINARY_SIGNATURE.length).equals(DOC_BINARY_SIGNATURE)
    ) {
      throw new Error("The uploaded file is not a valid DOC document.");
    }
  } else if (
    detectedMimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    if (
      fileBuffer.length < 4 ||
      fileBuffer[0] !== 0x50 ||
      fileBuffer[1] !== 0x4b ||
      ![0x03, 0x05, 0x07].includes(fileBuffer[2]) ||
      ![0x04, 0x06, 0x08].includes(fileBuffer[3])
    ) {
      throw new Error("The uploaded file is not a valid DOCX document.");
    }
  } else if (detectedMimeType === "text/plain") {
    // Plain text may contain tabs and line breaks, but not binary NUL bytes.
    if (fileBuffer.includes(0)) {
      throw new Error("The uploaded TXT file contains invalid binary data.");
    }
  }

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
export async function deleteApplicantDocument(fileId) {
  if (!fileId) {
    throw new Error("A Google Drive file ID is required for cleanup.");
  }

  const drive = getDriveClient();
  await drive.files.delete({ fileId });
}


// Policy library folders are fixed on the server and cannot be selected by
// browser requests.
const POLICY_FOLDER_IDS = {
  general: "1WiQnNvlYBIQ8AMpeXV3y3DDHlXem6p6Y",
  confidential: "14AXjP2Nd6EfOU6jQqDgpvJIq5MUirw1h",
};

export async function listPolicyDocuments({ includeConfidential = false } = {}) {
  const drive = getDriveClient();

  async function listFolder(folderId, category) {
    const files = [];
    let pageToken;

    do {
      const result = await drive.files.list({
        q: "'" + folderId + "' in parents and trashed = false",
        pageSize: 1000,
        pageToken,
        orderBy: "modifiedTime desc",
        fields: "nextPageToken, files(id, name, mimeType, modifiedTime, description, size)",
      });

      for (const file of result.data.files || []) {
        if (!file.id || !file.name || !file.mimeType) continue;
        const supported =
          file.mimeType === "application/vnd.google-apps.document" ||
          file.mimeType === "application/pdf";
        if (!supported) continue;

        files.push({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          modifiedTime: file.modifiedTime || "",
          description: file.description || "",
          size: file.size || "",
          category,
        });
      }
      pageToken = result.data.nextPageToken || undefined;
    } while (pageToken);

    return files;
  }

  const general = await listFolder(POLICY_FOLDER_IDS.general, "General");
  const confidential = includeConfidential
    ? await listFolder(POLICY_FOLDER_IDS.confidential, "Executive Office & HR")
    : [];

  return [...general, ...confidential].sort((a, b) => {
    return (Date.parse(b.modifiedTime) || 0) - (Date.parse(a.modifiedTime) || 0);
  });
}

export async function getPolicyDocumentPdf(fileId, { allowConfidential = false } = {}) {
  if (!fileId || typeof fileId !== "string" || fileId.length > 200) {
    throw new Error("A valid policy document ID is required.");
  }

  const drive = getDriveClient();
  const metadataResult = await drive.files.get({
    fileId,
    fields: "id, name, mimeType, parents, trashed",
  });
  const file = metadataResult.data;

  if (!file.id || file.trashed || !Array.isArray(file.parents)) {
    throw new Error("The requested policy document was not found.");
  }

  const isGeneral = file.parents.includes(POLICY_FOLDER_IDS.general);
  const isConfidential = file.parents.includes(POLICY_FOLDER_IDS.confidential);
  if (!isGeneral && !isConfidential) {
    throw new Error("The requested file is not in the policy library.");
  }
  if (isConfidential && !allowConfidential) {
    const error = new Error("You do not have permission to access this confidential policy.");
    error.statusCode = 403;
    throw error;
  }

  let response;
  if (file.mimeType === "application/vnd.google-apps.document") {
    response = await drive.files.export(
      { fileId, mimeType: "application/pdf" },
      { responseType: "arraybuffer" }
    );
  } else if (file.mimeType === "application/pdf") {
    response = await drive.files.get(
      { fileId, alt: "media" },
      { responseType: "arraybuffer" }
    );
  } else {
    throw new Error("This policy file cannot be converted to PDF.");
  }

  const buffer = Buffer.isBuffer(response.data)
    ? response.data
    : Buffer.from(response.data);

  if (!buffer.length) throw new Error("The policy document is empty.");
  if (buffer.length > 25 * 1024 * 1024) {
    throw new Error("The policy document is too large to download through the portal.");
  }

  return {
    buffer,
    fileName: String(file.name || "Royal-Pixel-Policy")
      .replace(/[\\/:*?"<>|\r\n]/g, "_")
      .replace(/\.pdf$/i, "")
      .slice(0, 140) + ".pdf",
  };
}


const TERMINATION_ATTACHMENTS_FOLDER_NAME = "Royal Pixel Management Group - Termination Attachments";
const TERMINATION_ALLOWED_TYPES = new Map([
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  [".txt", "text/plain"],
]);

export async function uploadTerminationAttachment({ fileName, mimeType, base64Data }) {
  if (!fileName || !mimeType || !base64Data) throw new Error("Attachment name, type, and contents are required.");
  const safeName = String(fileName).replace(/[\\/:*?"<>|]/g, "_").trim().slice(0, 140);
  const extension = safeName.slice(safeName.lastIndexOf(".")).toLowerCase();
  if (TERMINATION_ALLOWED_TYPES.get(extension) !== mimeType) {
    throw new Error("Disciplinary attachments must be PDF, DOC, DOCX, or TXT files.");
  }
  const cleanBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, "").replace(/\\s/g, "");
  if (!cleanBase64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64)) throw new Error("The attachment data is invalid.");
  const buffer = Buffer.from(cleanBase64, "base64");
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) throw new Error("Each attachment must be between 1 byte and 5 MB.");
  if (mimeType === "application/pdf" && !buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"))) throw new Error("The uploaded file is not a valid PDF.");
  if (mimeType === "application/msword" && !buffer.subarray(0, 8).equals(DOC_BINARY_SIGNATURE)) throw new Error("The uploaded file is not a valid DOC document.");
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
      !(buffer[0] === 0x50 && buffer[1] === 0x4b && [0x03,0x05,0x07].includes(buffer[2]) && [0x04,0x06,0x08].includes(buffer[3]))) {
    throw new Error("The uploaded file is not a valid DOCX document.");
  }
  if (mimeType === "text/plain" && buffer.includes(0)) throw new Error("The TXT attachment contains invalid binary data.");

  const drive = getDriveClient();
  const folderResult = await drive.files.list({
    q: "name = '" + TERMINATION_ATTACHMENTS_FOLDER_NAME + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    fields: "files(id,name)", pageSize: 10,
  });
  const folders = folderResult.data.files || [];
  if (folders.length > 1) throw new Error("Multiple termination attachment folders exist. Resolve the duplicates before uploading.");
  let folderId = folders[0]?.id;
  if (!folderId) {
    const created = await drive.files.create({
      requestBody: { name: TERMINATION_ATTACHMENTS_FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" },
      fields: "id",
    });
    folderId = created.data.id;
  }
  if (!folderId) throw new Error("Unable to prepare secure attachment storage.");
  const uploaded = await drive.files.create({
    requestBody: { name: randomUUID() + "-" + safeName, parents: [folderId] },
    media: { mimeType, body: Readable.from(buffer) },
    fields: "id,name,mimeType",
  });
  if (!uploaded.data.id) throw new Error("Google Drive did not return an attachment identifier.");
  return { fileId: uploaded.data.id, fileName: safeName, mimeType };
}

export async function getTerminationAttachment(fileId) {
  if (!fileId || typeof fileId !== "string" || fileId.length > 200) {
    throw new Error("A valid attachment identifier is required.");
  }
  const drive = getDriveClient();
  const metadata = await drive.files.get({
    fileId,
    fields: "id,name,mimeType,parents,trashed",
  });
  const file = metadata.data;
  if (!file.id || file.trashed || !file.parents?.length) {
    throw new Error("The requested attachment was not found.");
  }
  const folderResult = await drive.files.list({
    q: "name = '" + TERMINATION_ATTACHMENTS_FOLDER_NAME + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    fields: "files(id)",
    pageSize: 10,
  });
  const folderIds = (folderResult.data.files || []).map((folder) => folder.id).filter(Boolean);
  if (folderIds.length !== 1 || !file.parents.some((parent) => folderIds.includes(parent))) {
    throw new Error("The requested file is not in the private termination evidence folder.");
  }
  const media = await drive.files.get(
    { fileId, alt: "media" },
    { responseType: "arraybuffer" }
  );
  const buffer = Buffer.isBuffer(media.data) ? media.data : Buffer.from(media.data);
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
    throw new Error("The requested attachment is empty or exceeds the allowed size.");
  }
  return {
    buffer,
    fileName: String(file.name || "disciplinary-record").replace(/^[0-9a-f-]{36}-/i, "").replace(/[\\/:*?"<>|\\r\\n]/g, "_").slice(0, 140),
    mimeType: String(file.mimeType || "application/octet-stream"),
  };
}
