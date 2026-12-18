"use client";

import Link from "next/link";
import { TohldaLogo } from "@/components/Logo";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="status-shell">
      <div className="status-card">
        <TohldaLogo className="brand-logo" />
        <p className="status-code">Error</p>
        <h1 className="status-title">Something broke.</h1>
        <p className="status-body">The page didn&apos;t load. Try again. If it keeps happening, tell the admin.</p>
        <div className="status-actions">
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            Try again
          </button>
          <Link className="btn btn-secondary" href="/">
            Go to front desk
          </Link>
        </div>
        {error.digest && <p className="status-digest">Reference {error.digest}</p>}
      </div>
    </main>
  );
}
