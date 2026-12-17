"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { TohldaLogo } from "./Logo";

export function LoginForm({ showDemoHints }: { showDemoHints: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        setSubmitting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
      setSubmitting(false);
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
            Member Login &amp; Profile System for Admin and Front-Desk Staff.
          </p>
        </div>

        {error && (
          <div className="login-error" role="alert">
            {error}
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="login-email">Staff email</label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@tohlda.ph"
              autoComplete="username"
              autoCapitalize="none"
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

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
