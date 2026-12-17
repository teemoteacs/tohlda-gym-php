import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { manilaTodayParts } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const type = url.searchParams.get("type") === "attendance" ? "attendance" : "members";
  const branchId = resolveAllowedBranchId(session, url.searchParams.get("branch"));
  const repo = new GymRepository(await getDb());
  const { dateStr } = manilaTodayParts();

  const csv =
    type === "attendance"
      ? await repo.exportAttendanceCsv(branchId)
      : await repo.exportMembersCsv(branchId);

  const scopeSlug = branchId === null ? "all-branches" : `branch-${branchId}`;
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tohlda-${type}-${scopeSlug}-${dateStr}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
