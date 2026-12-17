import crypto from "node:crypto";
import type { SessionUser } from "./domain.ts";

export const SESSION_COOKIE_NAME = "tohlda_session";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function sessionSecret(): string {
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  return "tohlda-local-dev-session-secret-change-in-prod";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

interface SessionPayload extends SessionUser {
  exp: number;
}

export function signSessionToken(user: SessionUser): string {
  const payload: SessionPayload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", sessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  const expectedSig = crypto
    .createHmac("sha256", sessionSecret())
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed || typeof parsed.id !== "number" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      id: parsed.id,
      email: parsed.email,
      fullName: parsed.fullName,
      role: parsed.role === "admin" ? "admin" : "staff",
      branchId: parsed.branchId === null ? null : Number(parsed.branchId),
      branchName: parsed.branchName ?? null,
    };
  } catch {
    return null;
  }
}

export function resolveAllowedBranchId(
  session: SessionUser,
  requestedBranchParam: string | number | null | undefined
): number | null {
  if (session.role !== "admin") {
    return session.branchId;
  }
  if (requestedBranchParam === null || requestedBranchParam === undefined || requestedBranchParam === "" || requestedBranchParam === "all") {
    return null;
  }
  const parsed = Number(requestedBranchParam);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}
