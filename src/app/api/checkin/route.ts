import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = (await request.json()) as { query?: string; branchId?: number | string | null };
    const allowedBranchId = resolveAllowedBranchId(session, body.branchId);
    const repo = new GymRepository(await getDb());
    const result = await repo.recordCheckin({
      query: String(body.query ?? ""),
      allowedBranchId,
      recordedBy: session.id,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Check-in failed." },
      { status: 400 }
    );
  }
}
