import { authorizePolicyRequest, policyAuthError } from "./utils/policy-access.mjs";
import { getPolicyDocumentPdf } from "./utils/google-drive.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
};

function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  };
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "GET") return jsonResponse(405, { success: false, error: "Method not allowed." });

  const auth = await authorizePolicyRequest(event);
  if (!auth.ok) return policyAuthError(auth, { ...headers, "Content-Type": "application/json" });

  const fileId = event.queryStringParameters?.fileId || "";
  if (!fileId) return jsonResponse(400, { success: false, error: "A policy document ID is required." });

  try {
    const document = await getPolicyDocumentPdf(fileId, {
      allowConfidential: auth.canViewConfidential,
    });
    const disposition = event.queryStringParameters?.inline === "true" ? "inline" : "attachment";

    return {
      statusCode: 200,
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": disposition + '; filename="' + document.fileName.replace(/["\\]/g, "_") + '"',
      },
      body: document.buffer.toString("base64"),
      isBase64Encoded: true,
    };
  } catch (error) {
    if (error?.statusCode === 403) {
      return jsonResponse(403, { success: false, error: "You do not have permission to access this confidential policy." });
    }
    if ((error?.message || "").includes("not in the policy library") || (error?.message || "").includes("not found")) {
      return jsonResponse(404, { success: false, error: "The requested policy document was not found." });
    }
    console.error("Policy document retrieval failed:", error?.message || "Unknown error");
    return jsonResponse(500, { success: false, error: "The policy document could not be retrieved as a PDF." });
  }
};
