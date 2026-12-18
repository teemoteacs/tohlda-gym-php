import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { apiFailure, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const url = new URL(request.url);
    const branchId = resolveAllowedBranchId(session, url.searchParams.get("branch"));
    const includeClosed = url.searchParams.get("closed") === "1";
    const repo = new GymRepository(await getDb());
    const [requests, open] = await Promise.all([
      repo.listSignupRequests(branchId, includeClosed),
      repo.countOpenSignups(branchId),
    ]);
    return NextResponse.json({ requests, open }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiFailure(err, "Could not load sign-up requests.");
  }
}
