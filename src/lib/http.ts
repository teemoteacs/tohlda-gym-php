import { NextResponse } from "next/server";
import { UserError } from "./config";
import { getSession } from "./session";
import type { SessionUser } from "./domain";

export function apiFailure(err: unknown, fallback: string): NextResponse {
  if (err instanceof UserError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(fallback, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

export async function readJson<T extends object>(request: Request): Promise<T> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 64_000) throw new UserError("That request is too large.", 413);
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new UserError("Send a JSON object.");
    }
    return parsed as T;
  } catch (err) {
    if (err instanceof UserError) throw err;
    throw new UserError("Send valid JSON.");
  }
}

export async function requireSession(options: { admin?: boolean } = {}): Promise<SessionUser | NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  if (options.admin && session.role !== "admin") {
    return NextResponse.json({ error: "Only admins can do that." }, { status: 403 });
  }
  return session;
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "local";
}

export function isHttps(request: Request): boolean {
  return request.url.startsWith("https://") || request.headers.get("x-forwarded-proto") === "https";
}
