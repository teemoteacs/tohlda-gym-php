import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { PlanType } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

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
    const body = (await request.json()) as {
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

    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not register member." },
      { status: 400 }
    );
  }
}
