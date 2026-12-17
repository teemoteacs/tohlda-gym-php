import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { GymRepository } from "@/lib/repository";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (secret) {
    const authHeader = request.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const repo = new GymRepository(await getDb());
  const summary = await repo.runAutomatedReminders(null);
  return NextResponse.json({ ok: true, summary });
}
