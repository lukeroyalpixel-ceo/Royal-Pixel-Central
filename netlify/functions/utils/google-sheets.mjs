
import { google } from "googleapis";

const spreadsheetId = process.env.GOOGLE_SHEET_ID;
const serviceAccountValue = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!spreadsheetId) {
  throw new Error("Missing GOOGLE_SHEET_ID environment variable.");
}

if (!serviceAccountValue) {
  throw new Error("Missing FIREBASE_SERVICE_ACCOUNT environment variable.");
}

let credentials;

try {
  credentials = JSON.parse(serviceAccountValue);
} catch {
  throw new Error("FIREBASE_SERVICE_ACCOUNT contains invalid JSON.");
}

const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: [
    "https://www.googleapis.com/auth/spreadsheets",
  ],
});

const sheets = google.sheets({
  version: "v4",
  auth,
});

export async function getSheetRows(range) {
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
  });

  return result.data.values || [];
}

export async function appendSheetRow(range, values) {
  const result = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [values],
    },
  });

  return result.data;
}

export async function updateSheetRow(range, values) {
  const result = await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values,
    },
  });

  return result.data;
}

export { sheets, spreadsheetId };
