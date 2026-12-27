
import { useState } from "react";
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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const cleanUsername = username.trim().toLowerCase();

    if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError("Please enter a valid username.");
      return;
    }

    setLoading(true);

    try {
      const internalEmail =
        `${cleanUsername}@login.royalpixel.invalid`;

      await signInWithEmailAndPassword(
        auth,
        internalEmail,
        password
      );

      onLogin?.();
    } catch {
      setError("Invalid username or password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <img
          src="/royal-pixel-logo.png"
          alt="Royal Pixel"
          className="login-logo"
        />

        <div className="login-heading">
          <span className="login-eyebrow">
            ROYAL PIXEL MANAGEMENT GROUP
          </span>
          <h1>Welcome back</h1>
          <p>Sign in to access Royal Pixel Central.</p>
        </div>

        <form onSubmit={handleSubmit}>
          <label htmlFor="username">Username</label>
          <input
            id="username"
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Enter your username"
            autoComplete="username"
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />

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
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="login-footer">
          ROYAL PIXEL CENTRAL · SECURE EMPLOYEE PORTAL
        </div>
      </div>
    </div>
  );
}
