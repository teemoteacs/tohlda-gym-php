import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, signSessionToken } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { apiFailure, isHttps, readJson, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(request: Request) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const body = await readJson<{ currentPassword?: unknown; newPassword?: unknown }>(request);
    const repo = new GymRepository(await getDb());
    await repo.changeOwnPassword(session.id, String(body.currentPassword ?? ""), String(body.newPassword ?? ""));
    const refreshed = await repo.getSessionUser(session.id);
    const response = NextResponse.json({ ok: true });
    if (refreshed) {
      response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(refreshed), {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttps(request),
        path: "/",
        maxAge: SESSION_TTL_SECONDS,
      });
    }
    return response;
  } catch (err) {
    return apiFailure(err, "Could not change the password.");
  }
}
