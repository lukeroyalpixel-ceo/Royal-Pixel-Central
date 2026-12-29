
import { google } from "googleapis";

const disciplinarySpreadsheetId =
  process.env.DISCIPLINARY_SPREADSHEET_ID;

const serviceAccountValue =
  process.env.FIREBASE_SERVICE_ACCOUNT;

if (!disciplinarySpreadsheetId) {
  throw new Error(
    "Missing DISCIPLINARY_SPREADSHEET_ID environment variable."
  );
}

if (!serviceAccountValue) {
  throw new Error(
    "Missing FIREBASE_SERVICE_ACCOUNT environment variable."
  );
}

let credentials;

try {
  credentials = JSON.parse(serviceAccountValue);
} catch {
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT contains invalid JSON."
  );
}

const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: [
    "https://www.googleapis.com/auth/spreadsheets",
  ],
});

const disciplinarySheets = google.sheets({
  version: "v4",
  auth,
});

export async function getDisciplinarySheetRows(range) {
  const result =
    await disciplinarySheets.spreadsheets.values.get({
      spreadsheetId: disciplinarySpreadsheetId,
      range,
    });

  return result.data.values || [];
}

export async function appendDisciplinarySheetRow(
  range,
  values
) {
  const result =
    await disciplinarySheets.spreadsheets.values.append({
      spreadsheetId: disciplinarySpreadsheetId,
      range,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [values],
      },
    });

  return result.data;
}

export async function updateDisciplinarySheetRow(
  range,
  values
) {
  const result =
    await disciplinarySheets.spreadsheets.values.update({
      spreadsheetId: disciplinarySpreadsheetId,
      range,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values,
      },
    });

  return result.data;
}

export {
  disciplinarySheets,
  disciplinarySpreadsheetId,
};
