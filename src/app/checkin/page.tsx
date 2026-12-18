import type { Metadata } from "next";
import { getKioskBranch } from "@/lib/session";
import { KioskCheckin, KioskNotSetUp } from "@/components/KioskCheckin";

export const metadata: Metadata = { title: "Check in", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CheckinPage() {
  const branch = await getKioskBranch();
  if (!branch) return <KioskNotSetUp />;
  return <KioskCheckin branchName={branch.branchName} />;
}
