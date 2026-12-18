import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { PlanType } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";
import { apiFailure, readJson } from "@/lib/http";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const branchId = resolveAllowedBranchId(session, url.searchParams.get("branch"));
  const repo = new GymRepository(await getDb());
  const members = await repo.listMemberSnapshots(branchId);
  return NextResponse.json({ members });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = (await readJson(request)) as {
      branchId?: number;
      fullName?: string;
      phone?: string;
      email?: string;
      planType?: string;
      startsOn?: string;
      notes?: string;
    };

    const repo = new GymRepository(await getDb());
    const branches = await repo.listBranches();
    const defaultBranchId = branches[0]?.id ?? 1;
    const targetBranch =
      session.role === "admin"
        ? Number(body.branchId || defaultBranchId)
        : (session.branchId ?? defaultBranchId);

    const planType: PlanType = body.planType === "annual" ? "annual" : "monthly";
    const member = await repo.registerMember({
      branchId: targetBranch,
      fullName: String(body.fullName ?? ""),
      phone: String(body.phone ?? ""),
      email: String(body.email ?? ""),
      planType,
      startsOn: String(body.startsOn ?? ""),
      notes: String(body.notes ?? ""),
      recordedBy: session.id,
    });

    const pin = await repo.issueMemberPin(member.id, null);
    return NextResponse.json({ member, pin }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiFailure(err, "Could not register member.");
  }
}
