import { cookies } from "next/headers";
import { KIOSK_COOKIE_NAME, SESSION_COOKIE_NAME, verifyKioskToken, verifySessionToken } from "./auth";
import { getDb } from "./db";
import type { SessionUser } from "./domain";
import { GymRepository } from "./repository";

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const claimed = verifySessionToken(jar.get(SESSION_COOKIE_NAME)?.value);
  if (!claimed) return null;
  const repo = new GymRepository(await getDb());
  return repo.getSessionUser(claimed.id, claimed.sessionVersion);
}

export async function getKioskBranch(): Promise<{ branchId: number; branchName: string } | null> {
  const jar = await cookies();
  const claimed = verifyKioskToken(jar.get(KIOSK_COOKIE_NAME)?.value);
  if (!claimed) return null;
  const repo = new GymRepository(await getDb());
  if ((await repo.getKioskVersion()) !== claimed.version) return null;
  const branch = (await repo.listBranches()).find((b) => b.id === claimed.branchId);
  return branch ? { branchId: branch.id, branchName: branch.name } : null;
}
