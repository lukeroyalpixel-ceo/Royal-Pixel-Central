
import { adminAuth } from "./utils/firebase-admin.mjs";
import {
  getSheetRows,
  updateSheetRow,
} from "./utils/google-sheets.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
}

function getColumn(row, headerRow, name) {
  const index = headerRow.indexOf(name);
  return index === -1 ? "" : String(row[index] ?? "").trim();
}

function isActive(status) {
  return ["active", "true", "yes", "1"].includes(
    String(status ?? "").trim().toLowerCase()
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

  if (event.httpMethod !== "POST") {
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

    const apiKey = process.env.VITE_FIREBASE_API_KEY;

    if (!apiKey) {
      return response(500, {
        error: "Firebase API configuration is missing.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(token, true);
    const userRecord = await adminAuth.getUser(decodedToken.uid);

    if (userRecord.disabled) {
      return response(403, {
        error: "Your Firebase account is disabled.",
      });
    }

    const claims = userRecord.customClaims || {};

    if (claims.mustChangePassword !== true) {
      return response(200, {
        success: true,
        message: "No password change is required.",
      });
    }

    const marker = Number(claims.mustChangePasswordAt);

    if (!Number.isFinite(marker) || marker <= 0) {
      return response(409, {
        error: "Password-change verification information is missing. Contact an administrator.",
      });
    }

    // Firebase Admin Node.js metadata does not expose passwordUpdatedAt.
    // Use Firebase Authentication REST lookup with the authenticated ID token.
    const lookupResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          idToken: token,
        }),
      }
    );

    const lookupResult = await lookupResponse.json().catch(() => ({}));

    if (!lookupResponse.ok) {
      console.error(
        "Firebase password verification lookup failed:",
        lookupResult.error?.message || lookupResponse.status
      );

      return response(502, {
        error: "Unable to verify the password update with Firebase.",
      });
    }

    const firebaseUser = lookupResult.users?.[0];

    if (
      !firebaseUser ||
      firebaseUser.localId !== decodedToken.uid
    ) {
      return response(401, {
        error: "Firebase account verification failed.",
      });
    }

    const passwordUpdatedAt = Number(
      firebaseUser.passwordUpdatedAt
    );

    if (
      !Number.isFinite(passwordUpdatedAt) ||
      passwordUpdatedAt < marker
    ) {
      return response(403, {
        error: "Firebase has not confirmed a password change made after the requirement was established.",
      });
    }

    const employeeRows = await getSheetRows("'Employees'!A1:N");

    if (employeeRows.length < 2) {
      return response(404, {
        error: "Employee record could not be found.",
      });
    }

    const employeeHeaders = employeeRows[0];

    const requiredColumns = [
      "FirebaseUID",
      "AccountStatus",
      "MustChangePassword",
      "UpdatedAt",
    ];

    if (
      !requiredColumns.every((column) =>
        employeeHeaders.includes(column)
      )
    ) {
      return response(500, {
        error: "Employees worksheet is missing required columns.",
      });
    }

    const matches = [];

    employeeRows.slice(1).forEach((row, index) => {
      if (
        getColumn(row, employeeHeaders, "FirebaseUID") ===
        decodedToken.uid
      ) {
        matches.push({
          row,
          sheetRowNumber: index + 2,
        });
      }
    });

    if (matches.length !== 1) {
      return response(409, {
        error: "Exactly one employee record must be linked to this account.",
      });
    }

    const { row, sheetRowNumber } = matches[0];

    if (!isActive(getColumn(row, employeeHeaders, "AccountStatus"))) {
      return response(403, {
        error: "Your employee account is not active.",
      });
    }

    const originalRow = [...row];
    const updatedRow = [...row];

    while (updatedRow.length < employeeHeaders.length) {
      updatedRow.push("");
    }

    const passwordFlagIndex =
      employeeHeaders.indexOf("MustChangePassword");

    const updatedAtIndex =
      employeeHeaders.indexOf("UpdatedAt");

    updatedRow[passwordFlagIndex] = "FALSE";
    updatedRow[updatedAtIndex] = new Date().toISOString();

    let sheetUpdateAttempted = false;
    let claimsUpdateAttempted = false;

    try {
      // Mark each operation before awaiting it because a remote write may
      // succeed even when the client receives a timeout or connection error.
      sheetUpdateAttempted = true;

      await updateSheetRow(
        `'Employees'!A${sheetRowNumber}:N${sheetRowNumber}`,
        [updatedRow.slice(0, employeeHeaders.length)]
      );

      const updatedClaims = { ...claims };

      delete updatedClaims.mustChangePassword;
      delete updatedClaims.mustChangePasswordAt;

      claimsUpdateAttempted = true;

      await adminAuth.setCustomUserClaims(
        decodedToken.uid,
        updatedClaims
      );
    } catch (completionError) {
      // Restore both stores after either write fails or has an ambiguous
      // outcome. Each rollback is attempted independently.
      if (claimsUpdateAttempted) {
        try {
          await adminAuth.setCustomUserClaims(
            decodedToken.uid,
            claims
          );
        } catch (rollbackClaimsError) {
          console.error(
            "Password-change claims rollback failed:",
            rollbackClaimsError.message
          );
        }
      }

      if (sheetUpdateAttempted) {
        try {
          await updateSheetRow(
            `'Employees'!A${sheetRowNumber}:N${sheetRowNumber}`,
            [originalRow.slice(0, employeeHeaders.length)]
          );
        } catch (rollbackSheetError) {
          console.error(
            "Password-change worksheet rollback failed:",
            rollbackSheetError.message
          );
        }
      }

      throw completionError;
    }

    return response(200, {
      success: true,
      message: "Password change completed successfully.",
    });
  } catch (error) {
    console.error(
      "Complete password change error:",
      error.message
    );

    if (
      error.code === "auth/id-token-expired" ||
      error.code === "auth/invalid-id-token" ||
      error.code === "auth/id-token-revoked"
    ) {
      return response(401, {
        error: "Your session is invalid or expired. Please sign in again.",
      });
    }

    return response(500, {
      error: "Unable to complete the password change.",
    });
  }
};
