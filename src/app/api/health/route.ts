import { NextResponse } from "next/server";
import { cronSecret, isDemoMode, isProduction } from "@/lib/config";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

function envChecks() {
  const sessionConfigured = (process.env.SESSION_SECRET ?? "").length >= 32;
  const cronConfigured = cronSecret().length > 0;
  const emailLive = Boolean(process.env.RESEND_API_KEY);
  const bootstrapAdminPending = Boolean(
    (process.env.BOOTSTRAP_ADMIN_EMAIL ?? "").trim() || process.env.BOOTSTRAP_ADMIN_PASSWORD
  );
  return {
    production: isProduction(),
    demoMode: isDemoMode(),
    sessionSecret: sessionConfigured,
    cronSecret: cronConfigured,
    emailLive,
    bootstrapAdminPending,
  };
}

export async function GET() {
  const checks = envChecks();
  try {
    const db = await getDb();
    await db.query("SELECT 1 AS ok");
    const ready = !checks.production || (checks.sessionSecret && checks.cronSecret);
    return NextResponse.json(
      {
        ok: true,
        ready,
        database: "connected",
        dialect: db.dialect,
        checks,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("Health check failed", err);
    return NextResponse.json(
      {
        ok: false,
        ready: false,
        database: "error",
        checks,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
