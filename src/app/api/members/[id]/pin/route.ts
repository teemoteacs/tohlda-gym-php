import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { apiFailure, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const memberId = Number((await context.params).id);
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
    }
    const repo = new GymRepository(await getDb());
    const pin = await repo.issueMemberPin(memberId, session.role === "admin" ? null : session.branchId);
    return NextResponse.json({ pin }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiFailure(err, "Could not issue a PIN.");
  }
}
