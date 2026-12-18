import { redirect } from "next/navigation";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { manilaTodayParts } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";
import { GymApp } from "@/components/GymApp";
import { Intro } from "@/components/Intro";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const branchId = resolveAllowedBranchId(session, null);
  const repo = new GymRepository(await getDb());
  const [dashboard, branches, templates, dispatches, staff] = await Promise.all([
    repo.getDashboard(branchId),
    repo.listBranches(),
    repo.listTemplates(),
    repo.recentDispatches(branchId, 30),
    session.role === "admin" ? repo.listStaff() : Promise.resolve([]),
  ]);

  const { dateStr } = manilaTodayParts();

  return (
    <>
      <Intro />
      <GymApp
      initialUser={session}
      initialBranchId={branchId}
      initialBranches={branches}
      initialDashboard={dashboard}
      initialTemplates={templates}
      initialDispatches={dispatches}
      initialStaff={staff}
      todayDateStr={dateStr}
      emailLive={Boolean(process.env.RESEND_API_KEY)}
      />
    </>
  );
}
