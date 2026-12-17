import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const memberId = Number(id);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
  }

  const allowedBranch = session.role === "admin" ? null : session.branchId;
  const repo = new GymRepository(await getDb());
  const detail = await repo.getMemberDetail(memberId, allowedBranch);
  if (!detail) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function PATCH(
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
    const body = (await request.json()) as {
      branchId?: number;
      fullName?: string;
      phone?: string;
      email?: string;
      notes?: string;
    };
    const allowedBranch = session.role === "admin" ? null : session.branchId;
    const repo = new GymRepository(await getDb());
    const member = await repo.updateMember({
      memberId,
      allowedBranchId: allowedBranch,
      branchId: Number(body.branchId || session.branchId || 1),
      fullName: String(body.fullName ?? ""),
      phone: String(body.phone ?? ""),
      email: String(body.email ?? ""),
      notes: String(body.notes ?? ""),
    });
    return NextResponse.json({ member });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update member." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Only admins can delete members." }, { status: 403 });
  }

  const { id } = await context.params;
  const memberId = Number(id);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    return NextResponse.json({ error: "Invalid member ID." }, { status: 400 });
  }

  const repo = new GymRepository(await getDb());
  await repo.deleteMember(memberId);
  return NextResponse.json({ ok: true });
}
