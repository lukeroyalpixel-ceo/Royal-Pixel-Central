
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

  if (suppliedKey !== setupKey) {
    return jsonResponse(403, {
      error: "Invalid setup key.",
    });
  }

  try {
    const existingUsers = await adminAuth.listUsers(1);

    if (existingUsers.users.length > 0) {
      return jsonResponse(409, {
        error: "Initial administrator setup has already been completed.",
      });
    }

    const body = await request.json();

    const username = String(body.username || "")
      .trim()
      .toLowerCase();

    const password = String(body.password || "");
    const displayName = String(body.displayName || "").trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return jsonResponse(400, {
        error: "Invalid username.",
      });
    }

    if (password.length < 12) {
      return jsonResponse(400, {
        error: "Password must contain at least 12 characters.",
      });
    }

    if (!displayName) {
      return jsonResponse(400, {
        error: "Display name is required.",
      });
    }

    const email = `${username}@login.royalpixel.invalid`;

    const user = await adminAuth.createUser({
      email,
      password,
      displayName,
      disabled: false,
    });

    try {
      await adminAuth.setCustomUserClaims(user.uid, {
        username,
        role: "Administrator",
        department: "Executive Office",
        mustChangePassword: false,
      });
    } catch (error) {
      await adminAuth.deleteUser(user.uid);
      throw error;
    }

    return jsonResponse(201, {
      message: "Initial administrator created successfully.",
      uid: user.uid,
      username,
      role: "Administrator",
    });
  } catch (error) {
    console.error("Administrator setup failed:", error);

    return jsonResponse(500, {
      error: "Unable to complete administrator setup.",
    });
  }
};
