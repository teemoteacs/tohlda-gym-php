import { NextResponse } from "next/server";
import { KIOSK_COOKIE_NAME, KIOSK_TTL_SECONDS, resolveAllowedBranchId, signKioskToken } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { apiFailure, isHttps, readJson, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(request: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const body = await readJson<{ branchId?: unknown }>(request);
    const branchId = resolveAllowedBranchId(session, body.branchId as string | number | null);
    if (branchId === null) {
      return NextResponse.json({ error: "Choose the branch this device belongs to." }, { status: 400 });
    }
    const repo = new GymRepository(await getDb());
    await repo.requireBranch(branchId);
    const version = await repo.getKioskVersion();
    const response = NextResponse.json({ ok: true });
    response.cookies.set(KIOSK_COOKIE_NAME, signKioskToken({ branchId, version }), {
      httpOnly: true,
      sameSite: "strict",
      secure: isHttps(request),
      path: "/",
      maxAge: KIOSK_TTL_SECONDS,
    });
    return response;
  } catch (err) {
    return apiFailure(err, "Could not set up this device.");
  }
}

export async function DELETE() {
  const session = await requireSession({ admin: true });
  if (session instanceof NextResponse) return session;
  try {
    const repo = new GymRepository(await getDb());
    await repo.bumpKioskVersion();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiFailure(err, "Could not sign out the kiosks.");
  }
}
