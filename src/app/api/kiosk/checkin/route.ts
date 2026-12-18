import { NextResponse } from "next/server";
import { KIOSK_COOKIE_NAME, verifyKioskToken } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { apiFailure, clientKey, readJson } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function POST(request: Request) {
  try {
    const cookieHeader = request.headers.get("cookie") ?? "";
    const raw = cookieHeader
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${KIOSK_COOKIE_NAME}=`))
      ?.slice(KIOSK_COOKIE_NAME.length + 1);
    const kiosk = verifyKioskToken(raw);
    const repo = new GymRepository(await getDb());
    if (!kiosk || (await repo.getKioskVersion()) !== kiosk.version) {
      return NextResponse.json({ error: "This device is not set up for check-in. Ask the front desk." }, { status: 403 });
    }

    const body = await readJson<{ identifier?: unknown; pin?: unknown }>(request);
    const identifier = String(body.identifier ?? "").trim().slice(0, 80);
    const pin = String(body.pin ?? "");

    const target = await repo.findMemberForLogin(identifier);
    const typedKey = `kiosk-id:${identifier.toLowerCase().replace(/[\s\-().]/g, "")}`;
    const keys = [`kiosk-ip:${clientKey(request)}`, typedKey];
    if (target) keys.push(`kiosk-member:${target.id}`);
    const waitMs = await repo.checkLoginThrottle(keys);
    if (waitMs > 0) {
      const minutes = Math.ceil(waitMs / 60_000);
      return NextResponse.json(
        { error: `Too many tries. See the front desk or wait ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` },
        { status: 429 }
      );
    }

    const result = await repo.kioskCheckin(identifier, pin, kiosk.branchId);
    if (!result) {
      await repo.recordLoginFailure(keys);
      return NextResponse.json({ error: "That code or PIN doesn't match. Check it and try again." }, { status: 401 });
    }
    await repo.clearLoginFailures(keys.slice(1));
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiFailure(err, "Check-in didn't go through. Try again or see the front desk.");
  }
}
