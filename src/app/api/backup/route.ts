import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { manilaTodayParts } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Only admins can export full backups." }, { status: 403 });
  }

  const repo = new GymRepository(await getDb());
  const backup = await repo.exportFullBackupJson();
  const { dateStr } = manilaTodayParts();

  return new NextResponse(JSON.stringify(backup, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tohlda-backup-${dateStr}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
