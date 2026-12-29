
import { useState, type FormEvent } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "./firebase";
import "./Login.css";

interface LoginProps {
  onLogin?: () => void;
}

export default function Login({ onLogin }: LoginProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const cleanUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError(
        "Please enter a valid username. Usernames must be 3–32 characters and may contain letters, numbers, periods, underscores, and hyphens."
      );
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);

    try {
      const email = `${cleanUsername}@login.royalpixel.invalid`;

      await signInWithEmailAndPassword(auth, email, password);

      onLogin?.();
    } catch (err: unknown) {
      const firebaseError = err as { code?: string };

      switch (firebaseError.code) {
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
          setError("Incorrect username or password.");
          break;

        case "auth/too-many-requests":
          setError(
            "Too many unsuccessful login attempts. Please try again later."
          );
          break;

        case "auth/user-disabled":
          setError(
            "This account has been disabled. Please contact administration."
          );
          break;

        case "auth/network-request-failed":
          setError(
            "A network error occurred. Please check your connection."
          );
          break;

        case "auth/invalid-api-key":
          setError(
            "The authentication configuration is invalid. Please contact administration."
          );
          break;

        default:
          console.error("Login error:", err);
          setError("Unable to sign in. Please try again.");
          break;
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-logo">
          <img
            src="/royal-pixel-logo.png"
            alt="Royal Pixel Management Group LLC"
          />
        </div>

        <div className="login-heading">
          <p className="login-eyebrow">ROYAL PIXEL MANAGEMENT GROUP</p>
          <h1>Welcome Back</h1>
          <p>Sign in to access Royal Pixel Central.</p>
        </div>

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin}>
          <div className="login-field">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Enter your username"
              autoComplete="username"
              required
              disabled={loading}
            />
          </div>

          <div className="login-field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            className="login-submit"
            disabled={loading}
          >
            {loading ? "Signing In..." : "Sign In"}
          </button>
        </form>

        <footer className="login-footer">
          <p>Royal Pixel Management Group LLC</p>
          <p>Authorized Personnel Only</p>
        </footer>
      </section>
    </main>
  );
}
