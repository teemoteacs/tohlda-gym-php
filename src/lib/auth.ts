import crypto from "node:crypto";
import { sessionSecret } from "./config.ts";
import type { SessionUser } from "./domain.ts";

export const SESSION_COOKIE_NAME = "tohlda_session";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 3;

const DUMMY_HASH = hashPasswordSync("tohlda-dummy-password-for-timing");

function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

export function burnPasswordCheck(password: string): void {
  verifyPassword(password, DUMMY_HASH);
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
  sv: number;
}

export function signSessionToken(user: SessionUser): string {
  const payload: SessionPayload = {
    ...user,
    sv: user.sessionVersion ?? 1,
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
      sessionVersion: typeof parsed.sv === "number" ? parsed.sv : 1,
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

export const KIOSK_COOKIE_NAME = "tohlda_kiosk";
export const KIOSK_TTL_SECONDS = 60 * 60 * 24 * 365;

export interface KioskPayload {
  branchId: number;
  version: number;
}

export function signKioskToken(payload: KioskPayload): string {
  const body = {
    kind: "kiosk",
    branchId: payload.branchId,
    version: payload.version,
    exp: Math.floor(Date.now() / 1000) + KIOSK_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", sessionSecret()).update(`kiosk.${encoded}`).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyKioskToken(token: string | undefined): KioskPayload | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const provided = Buffer.from(token.slice(dot + 1), "utf8");
  const expected = Buffer.from(
    crypto.createHmac("sha256", sessionSecret()).update(`kiosk.${encoded}`).digest("base64url"),
    "utf8"
  );
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      kind?: string;
      branchId?: number;
      version?: number;
      exp?: number;
    };
    if (parsed.kind !== "kiosk") return null;
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!Number.isInteger(parsed.branchId) || !Number.isInteger(parsed.version)) return null;
    return { branchId: Number(parsed.branchId), version: Number(parsed.version) };
  } catch {
    return null;
  }
}
