import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { PlanType } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";
import { apiFailure, readJson } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const memberId = Number(id);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
  }

  try {
    const body = await readJson<{ planType?: string }>(request);
    const planType: PlanType = body.planType === "annual" ? "annual" : "monthly";
    const allowedBranch = session.role === "admin" ? null : session.branchId;
    const repo = new GymRepository(await getDb());
    const result = await repo.renewMember({
      memberId,
      allowedBranchId: allowedBranch,
      planType,
      recordedBy: session.id,
    });
    return NextResponse.json(result);
  } catch (err) {
    return apiFailure(err, "Could not renew membership.");
  }
}
