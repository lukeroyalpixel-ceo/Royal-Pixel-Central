
import { useState } from "react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { auth } from "./firebase";
import "./Login.css";

interface ChangePasswordProps {
  onComplete: () => void;
}

export default function ChangePassword({ onComplete }: ChangePasswordProps) {
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const user = auth.currentUser;

    if (!user || !user.email) {
      setError("Your login session is unavailable. Please sign in again.");
      return;
    }

    if (!temporaryPassword) {
      setError("Enter your temporary password.");
      return;
    }

    if (newPassword.length < 12) {
      setError("Your new password must contain at least 12 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    if (temporaryPassword === newPassword) {
      setError("Your new password must be different from your temporary password.");
      return;
    }

    setLoading(true);

    try {
      // Verify the temporary password with Firebase.
      const credential = EmailAuthProvider.credential(
        user.email,
        temporaryPassword
      );

      await reauthenticateWithCredential(user, credential);

      // Change the Firebase account password.
      await updatePassword(user, newPassword);

      // Refresh the authentication token.
      const token = await user.getIdToken(true);

      // Tell the backend that the mandatory password change is complete.
      const response = await fetch(
        "/.netlify/functions/complete-password-change",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error ||
            "Your password changed, but the account verification step failed. Contact the administrator before signing out."
        );
      }

      setTemporaryPassword("");
      setNewPassword("");
      setConfirmPassword("");

      onComplete();
    } catch (err) {
      const firebaseError = err as { code?: string; message?: string };

      if (firebaseError.code === "auth/wrong-password" ||
          firebaseError.code === "auth/invalid-credential") {
        setError("The temporary password is incorrect.");
      } else if (firebaseError.code === "auth/weak-password") {
        setError("The new password is not strong enough.");
      } else if (firebaseError.code === "auth/requires-recent-login") {
        setError("Firebase requires you to sign in again. Please contact the administrator.");
      } else {
        setError(
          firebaseError.message ||
            "Unable to complete the password change."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-header">
          <h1>Change Your Password</h1>
          <p>
            Your account requires a new password before you can access
            Royal Pixel Central.
          </p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-field">
            <label htmlFor="temporaryPassword">
              Temporary Password
            </label>
            <input
              id="temporaryPassword"
              type="password"
              autoComplete="current-password"
              value={temporaryPassword}
              onChange={(event) =>
                setTemporaryPassword(event.target.value)
              }
              placeholder="Enter your temporary password"
              required
              disabled={loading}
            />
          </div>

          <div className="login-field">
            <label htmlFor="newPassword">New Password</label>
            <input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Enter a new password"
              minLength={12}
              required
              disabled={loading}
            />
          </div>

          <div className="login-field">
            <label htmlFor="confirmPassword">
              Confirm New Password
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              placeholder="Confirm your new password"
              minLength={12}
              required
              disabled={loading}
            />
          </div>

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="login-submit"
            disabled={loading}
          >
            {loading ? "Changing Password..." : "Change Password"}
          </button>
        </form>

        <p className="login-footer">
          Your new password must be at least 12 characters long.
        </p>
      </section>
    </main>
  );
}
