import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { apiFailure, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;

  const { id } = await context.params;
  const attendanceId = Number(id);
  if (!Number.isInteger(attendanceId) || attendanceId <= 0) {
    return NextResponse.json({ error: "Invalid attendance ID." }, { status: 400 });
  }

  try {
    const allowedBranch = session.role === "admin" ? null : session.branchId;
    const repo = new GymRepository(await getDb());
    const result = await repo.recordCheckout(attendanceId, allowedBranch);
    return NextResponse.json(result);
  } catch (err) {
    return apiFailure(err, "Could not record time out.");
  }
}
