
import {
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";

const serviceAccountValue = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!serviceAccountValue) {
  throw new Error(
    "Missing FIREBASE_SERVICE_ACCOUNT environment variable."
  );
}

let serviceAccount;

try {
  serviceAccount = JSON.parse(serviceAccountValue);
} catch {
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT is not valid JSON."
  );
}

const firebaseApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        credential: cert(serviceAccount),
        projectId:
          process.env.FIREBASE_PROJECT_ID ||
          serviceAccount.project_id,
      });
console.log("Firebase diagnostic:", {
  projectId: firebaseApp.options.projectId,
  serviceAccountProjectId: serviceAccount.project_id,
  serviceAccountEmail: serviceAccount.client_email,
  hasPrivateKey: Boolean(serviceAccount.private_key),
});
export const adminAuth = getAuth(firebaseApp);
