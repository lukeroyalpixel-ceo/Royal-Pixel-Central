
import { adminAuth } from "./utils/firebase-admin.mjs";

const headers = {
  "Content-Type": "application/json",
};

function response(statusCode, data) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(data),
  };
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
    // Verify the administrator's Firebase session.
    const authorization = event.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return response(401, {
        error: "Authentication required.",
      });
    }

    const decodedToken = await adminAuth.verifyIdToken(
      token,
      true
    );

    if (decodedToken.role !== "Administrator") {
      return response(403, {
        error: "Administrator access required.",
      });
    }

    const body = JSON.parse(event.body || "{}");

    const username = String(body.username || "")
      .trim()
      .toLowerCase();

    const password = String(body.temporaryPassword || "");
    const displayName = String(body.displayName || "").trim();
    const role = String(body.role || "").trim();
    const department = String(body.department || "").trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return response(400, {
        error: "Username must be 3–32 characters and use only letters, numbers, periods, underscores, or hyphens.",
      });
    }

    if (password.length < 12) {
      return response(400, {
        error: "Temporary passwords must contain at least 12 characters.",
      });
    }

    if (!displayName || !role || !department) {
      return response(400, {
        error: "Name, role, and department are required.",
      });
    }

    const internalEmail =
      `${username}@login.royalpixel.invalid`;

    // Create the Firebase employee account.
    const user = await adminAuth.createUser({
      email: internalEmail,
      password,
      displayName,
      disabled: false,
    });

    try {
      // Set initial employee permissions and password-change requirement.
      await adminAuth.setCustomUserClaims(user.uid, {
        role,
        department,
        username,
        mustChangePassword: true,
      });
    } catch (claimError) {
      // Avoid leaving an account without its required permissions.
      await adminAuth.deleteUser(user.uid);
      throw claimError;
    }

    return response(201, {
      message: "Employee account created successfully.",
      uid: user.uid,
      username,
      displayName,
      role,
      department,
      mustChangePassword: true,
    });
  } catch (error) {
    console.error("Employee account creation failed:", error);

    if (error.code === "auth/email-already-exists") {
      return response(409, {
        error: "That username is already in use.",
      });
    }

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
      error: "Unable to create employee account.",
    });
  }
};
