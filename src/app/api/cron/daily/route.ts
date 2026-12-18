import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { cronSecret, isProduction } from "@/lib/config";
import { getDb } from "@/lib/db";
import { apiFailure } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  const secret = cronSecret();
  if (!secret) return !isProduction();
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const repo = new GymRepository(await getDb());
    const summary = await repo.runAutomatedReminders(null);
    const purgedSignups = await repo.purgeStaleSignups();
    return NextResponse.json({ ok: true, summary, purgedSignups });
  } catch (err) {
    return apiFailure(err, "The daily reminder run failed.");
  }
}
