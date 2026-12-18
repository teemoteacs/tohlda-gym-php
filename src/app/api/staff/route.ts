import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { UserRole } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";
import { apiFailure, readJson } from "@/lib/http";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const repo = new GymRepository(await getDb());
  const [staff, branches] = await Promise.all([repo.listStaff(), repo.listBranches()]);
  return NextResponse.json({ staff, branches });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = (await readJson(request)) as {
      kind?: "staff" | "branch";
      email?: string;
      password?: string;
      fullName?: string;
      role?: string;
      branchId?: number | null;
      id?: number;
      name?: string;
      address?: string;
    };
    const repo = new GymRepository(await getDb());

    if (body.kind === "branch") {
      await repo.updateBranch(Number(body.id), String(body.name ?? ""), String(body.address ?? ""));
      return NextResponse.json({ ok: true });
    }

    const role: UserRole = body.role === "admin" ? "admin" : "staff";
    const id = await repo.createStaff({
      email: String(body.email ?? ""),
      password: String(body.password ?? ""),
      fullName: String(body.fullName ?? ""),
      role,
      branchId: role === "admin" ? null : Number(body.branchId || 0) || null,
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    return apiFailure(err, "Staff action failed.");
  }
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = (await readJson(request)) as { id?: number; isActive?: boolean; password?: string };
    const repo = new GymRepository(await getDb());
    if (typeof body.password === "string") {
      await repo.resetStaffPassword(Number(body.id), body.password);
      return NextResponse.json({ ok: true });
    }
    await repo.toggleStaffActive(Number(body.id), Boolean(body.isActive), session.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiFailure(err, "Could not update staff status.");
  }
}
