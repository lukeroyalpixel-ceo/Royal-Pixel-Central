import { authorizePolicyRequest, policyAuthError } from "./utils/policy-access.mjs";
import { listPolicyDocuments } from "./utils/google-drive.mjs";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

function jsonResponse(statusCode, data) {
  return { statusCode, headers, body: JSON.stringify(data) };
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "GET") return jsonResponse(405, { success: false, error: "Method not allowed." });

  const auth = await authorizePolicyRequest(event);
  if (!auth.ok) return policyAuthError(auth, headers);

  try {
    const documents = await listPolicyDocuments({ includeConfidential: auth.canViewConfidential });
    return jsonResponse(200, {
      success: true,
      documents,
      permissions: { canViewConfidential: auth.canViewConfidential },
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Policy library listing failed:", error?.message || "Unknown error");
    return jsonResponse(500, {
      success: false,
      error: "The policy library could not be loaded. Check the Google Drive connection and permissions.",
    });
  }
};
