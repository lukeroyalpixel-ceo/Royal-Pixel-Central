
import { getSheetRows } from "./utils/google-sheets.mjs";

export const handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      body: JSON.stringify({
        error: "Method not allowed.",
      }),
    };
  }

  try {
    const headers = await getSheetRows("Employees!A1:N1");

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        success: true,
        message: "Google Sheets connection successful!",
        worksheet: "Employees",
        headers,
      }),
    };
  } catch (error) {
    console.error("Google Sheets test failed:", error);

    return {
      statusCode: 500,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        success: false,
        error: "Google Sheets connection failed.",
      }),
    };
  }
};
