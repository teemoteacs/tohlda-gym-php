import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { PlanType } from "@/lib/domain";
import { apiFailure, readJson, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const id = Number((await context.params).id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
    }
    const body = (await readJson(request)) as {
      action?: unknown;
      planType?: unknown;
      startsOn?: unknown;
      reason?: unknown;
    };
    const allowedBranchId = session.role === "admin" ? null : session.branchId;
    const repo = new GymRepository(await getDb());

    if (body.action === "review") {
      await repo.startSignupReview(id, allowedBranchId, session.id);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "decline") {
      await repo.declineSignup(id, allowedBranchId, session.id, String(body.reason ?? ""));
      return NextResponse.json({ ok: true });
    }
    if (body.action === "approve") {
      const planType: PlanType = body.planType === "annual" ? "annual" : "monthly";
      const result = await repo.approveSignup({
        id,
        allowedBranchId,
        planType,
        startsOn: String(body.startsOn ?? ""),
        staffId: session.id,
      });
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "Choose review, approve or decline." }, { status: 400 });
  } catch (err) {
    return apiFailure(err, "Could not update that sign-up request.");
  }
}
