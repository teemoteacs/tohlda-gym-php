import { NextResponse } from "next/server";
import { resolveAllowedBranchId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { TriggerType } from "@/lib/domain";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

const VALID_TRIGGERS = new Set<TriggerType>(["expiry_7d", "expiry_3d", "expiry_0d", "inactive_30d"]);

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const branchId = resolveAllowedBranchId(session, url.searchParams.get("branch"));
  const repo = new GymRepository(await getDb());
  const [templates, dispatches] = await Promise.all([
    repo.listTemplates(),
    repo.recentDispatches(branchId, 30),
  ]);
  return NextResponse.json({
    templates,
    dispatches,
    emailLive: Boolean(process.env.RESEND_API_KEY),
  });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = (await request.json()) as {
      mode?: "automated" | "manual";
      branchId?: number | string | null;
      memberId?: number;
      triggerType?: string;
    };
    const repo = new GymRepository(await getDb());

    if (body.mode === "manual") {
      const trigger = String(body.triggerType ?? "expiry_7d") as TriggerType;
      if (!VALID_TRIGGERS.has(trigger)) {
        return NextResponse.json({ error: "Invalid trigger type." }, { status: 400 });
      }
      const allowedBranch = session.role === "admin" ? null : session.branchId;
      const result = await repo.sendManualReminder(Number(body.memberId), allowedBranch, trigger);
      return NextResponse.json(result);
    }

    const branchId = resolveAllowedBranchId(session, body.branchId);
    const summary = await repo.runAutomatedReminders(branchId);
    return NextResponse.json({ summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Reminder action failed." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Only admins can edit reminder templates." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      triggerType?: string;
      subject?: string;
      bodyTemplate?: string;
      isEnabled?: boolean;
    };
    const trigger = String(body.triggerType ?? "") as TriggerType;
    if (!VALID_TRIGGERS.has(trigger)) {
      return NextResponse.json({ error: "Invalid trigger type." }, { status: 400 });
    }
    const repo = new GymRepository(await getDb());
    await repo.updateTemplate(
      trigger,
      String(body.subject ?? ""),
      String(body.bodyTemplate ?? ""),
      Boolean(body.isEnabled)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Template update failed." },
      { status: 400 }
    );
  }
}
