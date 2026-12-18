"use client";

import { useRef, useState, type FormEvent } from "react";
import { TohldaLogo } from "./Logo";

export function LoginForm({ showDemoHints }: { showDemoHints: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  function failed(message: string) {
    setError(message);
    setPassword("");
    setSubmitting(false);
    requestAnimationFrame(() => passwordRef.current?.focus());
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const fallback =
          res.status === 429
            ? "Too many attempts. Wait a few minutes and try again."
            : res.status === 401
              ? "Wrong email or password."
              : "Sign in failed. Try again.";
        failed(data.error || fallback);
        return;
      }
      // Full load so the app renders with the new session and the intro script runs.
      window.location.assign("/");
    } catch {
      failed("Can't reach the server. Check the connection and try again.");
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
  }

  return (
    <main className="login-shell">
      <div className="login-card">
        <div className="login-brand">
          <TohldaLogo className="brand-logo" />
          <p className="login-subtitle">
            Staff sign in for the front desk and admin.
          </p>
        </div>

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit} aria-busy={submitting}>
          <div className="form-field">
            <label htmlFor="login-email">Staff email</label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@tohlda.ph"
              autoComplete="username"
              inputMode="email"
              spellCheck={false}
              autoCapitalize="none"
              required
            />
          </div>
          <div className="form-field">
            <div className="login-label-row">
              <label htmlFor="login-password">Password</label>
              <button
                type="button"
                className="login-reveal"
                aria-controls="login-password"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? "Hide password" : "Show password"}
              </button>
            </div>
            <input
              ref={passwordRef}
              id="login-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary login-submit" disabled={submitting}>
            <span className="login-submit-label" data-hidden={submitting || undefined} aria-hidden={submitting}>
              Sign in
            </span>
            <span className="login-submit-label" data-hidden={!submitting || undefined} aria-hidden={!submitting}>
              Signing in…
            </span>
          </button>
        </form>

        <p className="login-note">Gym member? Use the check-in kiosk in the gym.</p>

        {showDemoHints && (
          <div className="demo-accounts">
            <span className="demo-label">Quick fill demo accounts</span>
            <div className="demo-chips">
              <button
                type="button"
                className="demo-chip"
                onClick={() => fillDemo("admin@tohlda.ph", "tohlda-admin")}
              >
                Admin (All Branches)
              </button>
              <button
                type="button"
                className="demo-chip"
                onClick={() => fillDemo("branch1@tohlda.ph", "tohlda-staff1")}
              >
                Staff · Branch 1
              </button>
              <button
                type="button"
                className="demo-chip"
                onClick={() => fillDemo("branch2@tohlda.ph", "tohlda-staff2")}
              >
                Staff · Branch 2
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
