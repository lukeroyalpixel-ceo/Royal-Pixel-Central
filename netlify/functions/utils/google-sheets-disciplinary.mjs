import { google } from "googleapis";

const disciplinarySpreadsheetId = process.env.DISCIPLINARY_SPREADSHEET_ID;
const serviceAccountValue = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!disciplinarySpreadsheetId) throw new Error("Missing DISCIPLINARY_SPREADSHEET_ID environment variable.");
if (!serviceAccountValue) throw new Error("Missing FIREBASE_SERVICE_ACCOUNT environment variable.");

let credentials;
try { credentials = JSON.parse(serviceAccountValue); }
catch { throw new Error("FIREBASE_SERVICE_ACCOUNT contains invalid JSON."); }

const auth = new google.auth.GoogleAuth({
  credentials,
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const disciplinarySheets = google.sheets({ version: "v4", auth });

export async function getDisciplinarySheetRows(range) {
  const result = await disciplinarySheets.spreadsheets.values.get({
    spreadsheetId: disciplinarySpreadsheetId,
    range,
  });
  return result.data.values || [];
}

export async function appendDisciplinarySheetRow(range, values) {
  const result = await disciplinarySheets.spreadsheets.values.append({
    spreadsheetId: disciplinarySpreadsheetId,
    range,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [values] },
  });
  return result.data;
}

export async function updateDisciplinarySheetRow(range, values) {
  const result = await disciplinarySheets.spreadsheets.values.update({
    spreadsheetId: disciplinarySpreadsheetId,
    range,
    valueInputOption: "RAW",
    requestBody: { values },
  });
  return result.data;
}

export async function ensureDisciplinaryRequestSheet(title, headers) {
  const metadata = await disciplinarySheets.spreadsheets.get({
    spreadsheetId: disciplinarySpreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });
  const existing = (metadata.data.sheets || []).find(
    (sheet) => sheet.properties?.title === title
  );

  if (!existing) {
    await disciplinarySheets.spreadsheets.batchUpdate({
      spreadsheetId: disciplinarySpreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title } } }],
      },
    });
  }

  const currentRows = await getDisciplinarySheetRows(`'${title}'!A1:Z1`);
  if (!currentRows.length || !currentRows[0]?.some((value) => String(value).trim())) {
    await updateDisciplinarySheetRow(`'${title}'!A1:${columnLetter(headers.length)}1`, [headers]);
  } else if (headers.some((header, index) => currentRows[0]?.[index] !== header)) {
    throw new Error(`The ${title} worksheet has unexpected column headers. Do not modify its structure automatically.`);
  }
}

function columnLetter(number) {
  let result = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor((number - 1) / 26);
  }
  return result;
}

export { disciplinarySheets, disciplinarySpreadsheetId };
