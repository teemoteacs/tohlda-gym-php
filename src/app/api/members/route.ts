import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { parseMemberTier, parsePlanType } from "@/lib/domain";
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
      dateOfBirth?: string;
      address?: string;
      medicalConditions?: string;
      allergies?: string;
      emergencyContactName?: string;
      emergencyContactPhone?: string;
      memberTier?: string;
      annualEnrolledOn?: string;
      annualExpiresOn?: string;
      consumableSessions?: number;
      waiverAccepted?: boolean;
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

    const planType = parsePlanType(body.planType);
    const member = await repo.registerMember({
      branchId: targetBranch,
      fullName: String(body.fullName ?? ""),
      phone: String(body.phone ?? ""),
      email: String(body.email ?? ""),
      dateOfBirth: String(body.dateOfBirth ?? ""),
      address: String(body.address ?? ""),
      medicalConditions: String(body.medicalConditions ?? ""),
      allergies: String(body.allergies ?? ""),
      emergencyContactName: String(body.emergencyContactName ?? ""),
      emergencyContactPhone: String(body.emergencyContactPhone ?? ""),
      memberTier: parseMemberTier(body.memberTier),
      annualEnrolledOn: String(body.annualEnrolledOn ?? ""),
      annualExpiresOn: String(body.annualExpiresOn ?? ""),
      consumableSessions: body.consumableSessions !== undefined ? Number(body.consumableSessions) : null,
      waiverAcceptedAt: body.waiverAccepted ? new Date().toISOString().slice(0, 19).replace("T", " ") : "",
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
