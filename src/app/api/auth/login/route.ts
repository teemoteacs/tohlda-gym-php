import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, signSessionToken } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { apiFailure, clientKey, isHttps, readJson } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(request: Request) {
  try {
    const body = await readJson<{ email?: unknown; password?: unknown }>(request);
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 190);
    const password = String(body.password ?? "");

    const repo = new GymRepository(await getDb());
    const keys = [`ip:${clientKey(request)}`, `acct:${email}`];
    const waitMs = await repo.checkLoginThrottle(keys);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60_000);
      return NextResponse.json(
        { error: `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` },
        { status: 429, headers: { "Retry-After": String(Math.ceil(waitMs / 1000)) } }
      );
    }

    const user = await repo.authenticate(email, password);
    if (!user) {
      await repo.recordLoginFailure(keys);
      return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    }

    await repo.clearLoginFailures([`acct:${email}`]);
    const response = NextResponse.json({ user });
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(user), {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps(request),
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    return response;
  } catch (err) {
    return apiFailure(err, "Sign in failed. Try again.");
  }
}
