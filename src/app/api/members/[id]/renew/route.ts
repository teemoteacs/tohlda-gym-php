import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { PlanType } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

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
    const body = (await request.json()) as { planType?: string };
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not renew membership." },
      { status: 400 }
    );
  }
}
