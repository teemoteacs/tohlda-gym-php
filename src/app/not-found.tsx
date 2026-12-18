import Link from "next/link";
import type { Metadata } from "next";
import { TohldaLogo } from "@/components/Logo";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <main className="status-shell">
      <div className="status-card">
        <TohldaLogo className="brand-logo" />
        <p className="status-code">404</p>
        <h1 className="status-title">Nothing here.</h1>
        <p className="status-body">This page doesn&apos;t exist or was moved.</p>
        <div className="status-actions">
          <Link className="btn btn-primary" href="/">
            Go to front desk
          </Link>
          <Link className="btn btn-secondary" href="/login">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
