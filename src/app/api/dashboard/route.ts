import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const branchId = resolveAllowedBranchId(session, url.searchParams.get("branch"));
  const repo = new GymRepository(await getDb());
  const [dashboard, branches, templates, dispatches] = await Promise.all([
    repo.getDashboard(branchId),
    repo.listBranches(),
    repo.listTemplates(),
    repo.recentDispatches(branchId, 30),
  ]);

  return NextResponse.json({
    user: session,
    activeBranchId: branchId,
    branches,
    dashboard,
    templates,
    dispatches,
  });
}
