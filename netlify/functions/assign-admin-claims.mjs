
import { adminAuth } from "./utils/firebase-admin.mjs";

function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

export default async (request) => {
  if (request.method !== "POST") {
    return jsonResponse(405, {
      error: "Method not allowed.",
    });
  }

  const setupKey = process.env.ADMIN_SETUP_KEY;
  const suppliedKey = request.headers.get("x-setup-key");

  if (!setupKey) {
    return jsonResponse(503, {
      error: "Administrator setup is not configured.",
    });
  }

  if (!suppliedKey || suppliedKey !== setupKey) {
    return jsonResponse(403, {
      error: "Invalid setup key.",
    });
  }

  try {
    const email = "admin@login.royalpixel.invalid";

    // Find the existing administrator account.
    const user = await adminAuth.getUserByEmail(email);

    // Assign administrator permissions.
    await adminAuth.setCustomUserClaims(user.uid, {
      username: "admin",
      role: "Administrator",
      department: "Executive Office",
      mustChangePassword: false,
    });

    // Require a fresh login to receive the updated claims.
    await adminAuth.revokeRefreshTokens(user.uid);

    console.log("Administrator claims assigned:", user.uid);

    return jsonResponse(200, {
      message: "Administrator permissions assigned successfully.",
      username: "admin",
      role: "Administrator",
      department: "Executive Office",
    });
  } catch (error) {
    console.error("Administrator claims assignment failed:", error);

    return jsonResponse(500, {
      error: "Unable to assign administrator permissions.",
    });
  }
};
