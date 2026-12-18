import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { apiFailure, readJson, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(request: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const body = await readJson<{ currentPassword?: unknown; newPassword?: unknown }>(request);
    const repo = new GymRepository(await getDb());
    await repo.changeOwnPassword(session.id, String(body.currentPassword ?? ""), String(body.newPassword ?? ""));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiFailure(err, "Could not change the password.");
  }
}
