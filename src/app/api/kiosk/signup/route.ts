import { NextResponse } from "next/server";
import { KIOSK_COOKIE_NAME, verifyKioskToken } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { apiFailure, clientKey, readJson } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export const maxDuration = 20;

export async function POST(request: Request) {
  try {
    const raw = (request.headers.get("cookie") ?? "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${KIOSK_COOKIE_NAME}=`))
      ?.slice(KIOSK_COOKIE_NAME.length + 1);
    const kiosk = verifyKioskToken(raw);
    const repo = new GymRepository(await getDb());
    if (!kiosk || (await repo.getKioskVersion()) !== kiosk.version) {
      return NextResponse.json({ error: "This device is not set up for sign-ups. Ask the front desk." }, { status: 403 });
    }

    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 400_000) return NextResponse.json({ error: "That photo is too large. Try again." }, { status: 413 });

    const keys = [`signup-ip:${clientKey(request)}`, `signup-device:${kiosk.branchId}`];
    if ((await repo.checkLoginThrottle(keys)) > 0) {
      return NextResponse.json({ error: "Too many sign-ups just now. Please ask the front desk." }, { status: 429 });
    }

    const body = (await readJson(request, 400_000)) as {
      fullName?: unknown;
      phone?: unknown;
      email?: unknown;
      dateOfBirth?: unknown;
      address?: unknown;
      medicalConditions?: unknown;
      allergies?: unknown;
      emergencyContactName?: unknown;
      emergencyContactPhone?: unknown;
      planInterest?: unknown;
      note?: unknown;
      photo?: unknown;
      consent?: unknown;
    };
    const id = await repo.createSignupRequest({
      branchId: kiosk.branchId,
      fullName: String(body.fullName ?? ""),
      phone: String(body.phone ?? ""),
      email: String(body.email ?? ""),
      dateOfBirth: String(body.dateOfBirth ?? ""),
      address: String(body.address ?? ""),
      medicalConditions: String(body.medicalConditions ?? ""),
      allergies: String(body.allergies ?? ""),
      emergencyContactName: String(body.emergencyContactName ?? ""),
      emergencyContactPhone: String(body.emergencyContactPhone ?? ""),
      planInterest: String(body.planInterest ?? "monthly"),
      note: String(body.note ?? ""),
      photo: String(body.photo ?? ""),
      consent: body.consent === true,
    });
    for (const key of keys) await repo.recordLoginFailure([key]);
    return NextResponse.json({ ok: true, ticket: id }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return apiFailure(err, "Your sign-up didn't go through. Please ask the front desk.");
  }
}
