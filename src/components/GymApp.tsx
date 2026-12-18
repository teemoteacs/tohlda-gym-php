"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type CSSProperties } from "react";
import {
  type Branch,
  type DispatchLog,
  type MemberSnapshot,
  type MessageTemplate,
  type PlanType,
  type SessionUser,
  type StaffAccount,
  type TriggerType,
  computeInitials,
  formatDaysBadge,
  formatShortDate,
  isCurrentlyValid,
  isDueForRenewal,
  plural,
  stateLabel,
  stateTone,
} from "@/lib/domain";
import type { DashboardPayload, SignupRequest } from "@/lib/repository";
import { TohldaLogo } from "./Logo";

type TabKey = "overview" | "members" | "signups" | "attendance" | "reminders" | "staff";
type MemberFilter = "all" | "active" | "expiring" | "expired" | "inactive" | "returning";

interface NoticeState {
  type: "success" | "info" | "error";
  message: string;
  member?: MemberSnapshot;
}

interface PinReveal {
  fullName: string;
  memberCode: string;
  pin: string;
}

interface MemberDetailData {
  snapshot: MemberSnapshot;
  cycles: Array<{
    id: number;
    plan_type: string;
    starts_on: string;
    expires_on: string;
    is_renewal: number;
    recorded_at: string;
  }>;
  attendance: Array<{ id: number; checked_in_at: string; branch_name: string }>;
  notifications: Array<{
    id: number;
    trigger_type: string;
    recipient: string;
    rendered_message: string;
    delivery_status: string;
    dispatched_at: string;
  }>;
}

interface Props {
  initialUser: SessionUser;
  initialBranchId: number | null;
  initialBranches: Branch[];
  initialDashboard: DashboardPayload;
  initialTemplates: MessageTemplate[];
  initialDispatches: DispatchLog[];
  initialStaff: StaffAccount[];
  todayDateStr: string;
  emailLive: boolean;
}

export function GymApp({
  initialUser,
  initialBranchId,
  initialBranches,
  initialDashboard,
  initialTemplates,
  initialDispatches,
  initialStaff,
  todayDateStr,
  emailLive,
}: Props) {
  const router = useRouter();
  const checkinRef = useRef<HTMLInputElement>(null);
  const fid = useId();

  const [user] = useState<SessionUser>(initialUser);
  const [tab, setTab] = useState<TabKey>("overview");
  const [branchId, setBranchId] = useState<number | null>(initialBranchId);
  const [branches, setBranches] = useState<Branch[]>(initialBranches);
  const [dashboard, setDashboard] = useState<DashboardPayload>(initialDashboard);
  const [templates, setTemplates] = useState<MessageTemplate[]>(initialTemplates);
  const [dispatches, setDispatches] = useState<DispatchLog[]>(initialDispatches);
  const [staff, setStaff] = useState<StaffAccount[]>(initialStaff);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [checkinQuery, setCheckinQuery] = useState("");
  const [memberFilter, setMemberFilter] = useState<MemberFilter>("all");
  const [memberSearch, setMemberSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const [showRegister, setShowRegister] = useState(false);
  const [renewTarget, setRenewTarget] = useState<MemberSnapshot | null>(null);
  const [renewPlan, setRenewPlan] = useState<PlanType>("monthly");
  const [editTarget, setEditTarget] = useState<MemberSnapshot | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<MemberDetailData | null>(null);
  const [pinReveal, setPinReveal] = useState<PinReveal | null>(null);
  const [pinConfirm, setPinConfirm] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);

  const [signups, setSignups] = useState<SignupRequest[] | null>(null);
  const [signupOpen, setSignupOpen] = useState(0);
  const [signupError, setSignupError] = useState("");
  const [signupSlow, setSignupSlow] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [ticket, setTicket] = useState<SignupRequest | null>(null);
  const [signupAnnounce, setSignupAnnounce] = useState("");
  const signupOpenRef = useRef<number | null>(null);
  const signupSeq = useRef(0);

  const [regForm, setRegForm] = useState({
    branchId: initialBranchId ?? initialBranches[0]?.id ?? 1,
    fullName: "",
    phone: "",
    email: "",
    planType: "monthly" as PlanType,
    startsOn: todayDateStr,
    notes: "",
  });

  const [editForm, setEditForm] = useState({
    branchId: initialBranches[0]?.id ?? 1,
    fullName: "",
    phone: "",
    email: "",
    notes: "",
  });

  const [staffForm, setStaffForm] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "staff" as "admin" | "staff",
    branchId: initialBranches[0]?.id ?? 1,
  });

  // Active tab lives in ?tab= so Back and Forward move between tabs without a reload.
  const tabFromUrl = useCallback((): TabKey => {
    const raw = new URLSearchParams(window.location.search).get("tab");
    const allowed: TabKey[] = ["overview", "members", "signups", "attendance", "reminders"];
    if (user.role === "admin") allowed.push("staff");
    return allowed.find((t) => t === raw) ?? "overview";
  }, [user.role]);

  function goTab(next: TabKey) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    if (url.href !== window.location.href) window.history.pushState(window.history.state, "", url);
  }

  useEffect(() => {
    setTab(tabFromUrl());
    const onPop = () => setTab(tabFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [tabFromUrl]);

  useEffect(() => {
    const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    setTheme(current);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        document.activeElement &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
      ) {
        e.preventDefault();
        checkinRef.current?.focus();
        checkinRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /**
   * Fetch wrapper that never throws: network and parse failures come back as
   * { res.ok: false, data.error }, and a 401 sends the browser to /login.
   */
  async function api<T extends { error?: string }>(
    url: string,
    init?: RequestInit,
  ): Promise<{ res: { ok: boolean; status: number }; data: T }> {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch {
      return {
        res: { ok: false, status: 0 },
        data: { error: "Could not reach the server. Check the connection and try again." } as T,
      };
    }
    if (res.status === 401) {
      router.push("/login");
      router.refresh();
      return { res: { ok: false, status: 401 }, data: { error: "Your session ended. Sign in again." } as T };
    }
    let data: T;
    try {
      data = (await res.json()) as T;
    } catch {
      data = {} as T;
    }
    if (!res.ok && !data.error) {
      data = { ...data, error: `Something went wrong (${res.status}). Try again.` };
    }
    return { res: { ok: res.ok, status: res.status }, data };
  }

  async function refreshAll(targetBranchId: number | null = branchId) {
    const q = targetBranchId === null ? "all" : String(targetBranchId);
    const { res, data } = await api<{
      error?: string;
      activeBranchId: number | null;
      branches: Branch[];
      dashboard: DashboardPayload;
      templates: MessageTemplate[];
      dispatches: DispatchLog[];
    }>(`/api/dashboard?branch=${encodeURIComponent(q)}`, { cache: "no-store" });
    if (!res.ok) {
      if (res.status !== 401) setNotice({ type: "error", message: data.error || "Could not refresh the dashboard." });
      return;
    }
    setBranchId(data.activeBranchId);
    setBranches(data.branches);
    setDashboard(data.dashboard);
    setTemplates(data.templates);
    setDispatches(data.dispatches);

    if (user.role === "admin") {
      const { res: sRes, data: sData } = await api<{ error?: string; staff: StaffAccount[]; branches: Branch[] }>(
        "/api/staff",
        { cache: "no-store" },
      );
      if (sRes.ok) {
        setStaff(sData.staff);
        setBranches(sData.branches);
      }
    }
  }

  async function loadSignups(closed: boolean = showClosed, target: number | null = branchId) {
    const seq = ++signupSeq.current;
    const q = target === null ? "all" : String(target);
    const { res, data } = await api<{ error?: string; requests?: SignupRequest[]; open?: number }>(
      `/api/signups?branch=${encodeURIComponent(q)}${closed ? "&closed=1" : ""}`,
      { cache: "no-store" },
    );
    if (seq !== signupSeq.current) return;
    if (!res.ok || !data.requests) {
      if (res.status !== 401) setSignupError(data.error || "Could not load sign-ups.");
      return;
    }
    setSignupError("");
    setSignups(data.requests);
    const open = data.open ?? 0;
    const prev = signupOpenRef.current;
    if (prev !== null && open > prev) {
      const added = open - prev;
      setSignupAnnounce(`${plural(added, "new sign-up request")}. ${open} waiting.`);
    }
    signupOpenRef.current = open;
    setSignupOpen(open);
  }

  const loadSignupsRef = useRef(loadSignups);
  loadSignupsRef.current = loadSignups;

  useEffect(() => {
    loadSignupsRef.current(showClosed, branchId);
  }, [showClosed, branchId]);

  useEffect(() => {
    function tick() {
      if (document.visibilityState === "visible") loadSignupsRef.current();
    }
    const timer = window.setInterval(tick, 30_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  useEffect(() => {
    if (signups !== null) {
      setSignupSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSignupSlow(true), 400);
    return () => window.clearTimeout(t);
  }, [signups]);

  async function handleSignupApproved(req: SignupRequest, member: MemberSnapshot, pin: string) {
    setTicket(null);
    setNotice({
      type: "success",
      message: `${member.fullName} (${member.memberCode}) approved and added to ${member.branchName}.`,
      member,
    });
    setPinReveal({ fullName: member.fullName, memberCode: member.memberCode, pin });
    await Promise.all([loadSignups(), refreshAll()]);
  }

  async function handleSignupDeclined(req: SignupRequest) {
    setTicket(null);
    setNotice({ type: "info", message: `Declined the request from ${req.fullName}. The photo was deleted.` });
    await loadSignups();
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("tohlda-gym:theme", next);
    } catch {}
  }

  async function handleLogout() {
    try {
      localStorage.removeItem("tohlda-gym:intro-seen");
      sessionStorage.removeItem("tohlda-gym:intro-seen");
    } catch {}
    await api("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleCheckin(e: FormEvent) {
    e.preventDefault();
    if (!checkinQuery.trim()) return;
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string;
        duplicate?: boolean;
        member?: MemberSnapshot; }>("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: checkinQuery, branchId }),
      });
      if (!res.ok || !data.member) {
        setNotice({ type: "error", message: data.error || "Check-in failed." });
      } else if (data.duplicate) {
        setNotice({
          type: "info",
          message: `${data.member.fullName} (${data.member.memberCode}) already checked in less than 10 minutes ago.`,
          member: data.member,
        });
      } else {
        const expired = !isCurrentlyValid(data.member.state);
        setNotice({
          type: expired ? "error" : "success",
          message: expired
            ? `${data.member.fullName} checked in. Membership expired, renew before they train.`
            : `${data.member.fullName} checked in. ${formatDaysBadge(data.member.daysRemaining)}.`,
          member: data.member,
        });
        setCheckinQuery("");
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function quickCheckinCode(code: string) {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string;
        duplicate?: boolean;
        member?: MemberSnapshot; }>("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: code, branchId }),
      });
      if (!res.ok || !data.member) {
        setNotice({ type: "error", message: data.error || "Check-in failed." });
      } else if (data.duplicate) {
        setNotice({
          type: "info",
          message: `${data.member.fullName} already checked in within the last 10 minutes.`,
          member: data.member,
        });
      } else {
        setNotice({
          type: isCurrentlyValid(data.member.state) ? "success" : "error",
          message: `${data.member.fullName} checked in (${data.member.branchName}).`,
          member: data.member,
        });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string; member?: MemberSnapshot; pin?: string }>("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(regForm),
      });
      if (!res.ok || !data.member) {
        setNotice({ type: "error", message: data.error || "Could not add member." });
        return;
      }
      setShowRegister(false);
      setRegForm({
        branchId: branchId ?? branches[0]?.id ?? 1,
        fullName: "",
        phone: "",
        email: "",
        planType: "monthly",
        startsOn: todayDateStr,
        notes: "",
      });
      setNotice({
        type: "success",
        message: `${data.member.fullName} (${data.member.memberCode}) added to ${data.member.branchName}.`,
        member: data.member,
      });
      if (data.pin) {
        setPinReveal({ fullName: data.member.fullName, memberCode: data.member.memberCode, pin: data.pin });
      }
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleRenew(e: FormEvent) {
    e.preventDefault();
    if (!renewTarget) return;
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string; member?: MemberSnapshot; newExpiry?: string }>(`/api/members/${renewTarget.id}/renew`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planType: renewPlan }),
      });
      if (!res.ok || !data.member) {
        setNotice({ type: "error", message: data.error || "Renewal failed." });
        return;
      }
      setRenewTarget(null);
      setNotice({
        type: "success",
        message: `${data.member.fullName} renewed until ${formatShortDate(data.newExpiry ?? null)}.`,
        member: data.member,
      });
      await refreshAll();
      if (drawerDetail?.snapshot.id === data.member.id) {
        await openDrawer(data.member.id);
      }
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(m: MemberSnapshot) {
    setEditTarget(m);
    setEditForm({
      branchId: m.branchId,
      fullName: m.fullName,
      phone: m.phone,
      email: m.email,
      notes: m.notes,
    });
  }

  async function handleEditSave(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string; member?: MemberSnapshot }>(`/api/members/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      if (!res.ok || !data.member) {
        setNotice({ type: "error", message: data.error || "Update failed." });
        return;
      }
      setEditTarget(null);
      setNotice({ type: "success", message: `Updated profile for ${data.member.fullName}.`, member: data.member });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMember(m: MemberSnapshot) {
    if (!window.confirm(`Delete ${m.fullName} (${m.memberCode}) and their check-in history?`)) return;
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string }>(`/api/members/${m.id}`, { method: "DELETE" });
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Delete failed." });
        return;
      }
      if (drawerDetail?.snapshot.id === m.id) setDrawerDetail(null);
      setNotice({ type: "success", message: `Removed ${m.fullName} from the directory.` });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function openDrawer(memberId: number) {
    const { res, data } = await api<MemberDetailData & { error?: string }>(`/api/members/${memberId}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      if (res.status !== 401) setNotice({ type: "error", message: data.error || "Could not open this member." });
      return;
    }
    setPinConfirm(false);
    setDrawerDetail(data);
  }

  async function handleRunReminders() {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string;
        summary?: { evaluatedMembers: number; dispatched: number; skippedAlreadySent: number }; }>("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "automated", branchId }),
      });
      if (!res.ok || !data.summary) {
        setNotice({ type: "error", message: data.error || "Reminder check failed." });
        return;
      }
      setNotice({
        type: "success",
        message: `Checked ${data.summary.evaluatedMembers} members. ${data.summary.dispatched} reminders logged, ${data.summary.skippedAlreadySent} skipped (already sent).`,
      });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleManualReminder(member: MemberSnapshot, triggerType: TriggerType) {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string; live?: boolean }>("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "manual", memberId: member.id, triggerType }),
      });
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Could not send reminder." });
        return;
      }
      setNotice({
        type: "success",
        message: data.live
          ? `Sent email reminder to ${member.fullName}.`
          : `Saved email reminder preview for ${member.fullName} (set RESEND_API_KEY for live email).`,
      });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTemplate(tpl: MessageTemplate) {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tpl),
      });
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Could not save template." });
        return;
      }
      setNotice({ type: "success", message: `Saved template for ${tpl.label}.` });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "staff", ...staffForm }),
      });
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Could not create staff account." });
        return;
      }
      setStaffForm({
        fullName: "",
        email: "",
        password: "",
        role: "staff",
        branchId: branches[0]?.id ?? 1,
      });
      setNotice({ type: "success", message: "Staff account created." });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStaff(account: StaffAccount) {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: account.id, isActive: !account.isActive }),
      });
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Update failed." });
        return;
      }
      setNotice({
        type: "success",
        message: `${account.fullName} is now ${!account.isActive ? "active" : "disabled"}.`,
      });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameBranch(b: Branch) {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "branch", id: b.id, name: b.name, address: b.address }),
      });
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Could not update branch." });
        return;
      }
      setNotice({ type: "success", message: `Updated ${b.name}.` });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleIssuePin(member: MemberSnapshot) {
    setPinBusy(true);
    try {
      const { res, data } = await api<{ error?: string; pin?: string }>(`/api/members/${member.id}/pin`, {
        method: "POST",
      });
      if (!res.ok || !data.pin) {
        setNotice({ type: "error", message: data.error || "Could not issue a new PIN." });
        return;
      }
      setPinConfirm(false);
      setPinReveal({ fullName: member.fullName, memberCode: member.memberCode, pin: data.pin });
    } finally {
      setPinBusy(false);
    }
  }

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return dashboard.snapshots.filter((m) => {
      const matchesFilter =
        memberFilter === "active"
          ? m.state === "active"
          : memberFilter === "expiring"
          ? m.state === "expiring_7d" || m.state === "expiring_3d" || m.state === "expires_today"
          : memberFilter === "expired"
          ? m.state === "expired"
          : memberFilter === "inactive"
          ? m.isInactive30Days
          : memberFilter === "returning"
          ? m.isReturning
          : true;
      if (!matchesFilter) return false;
      if (!q) return true;
      return `${m.fullName} ${m.memberCode} ${m.phone} ${m.email} ${m.branchName}`
        .toLowerCase()
        .includes(q);
    });
  }, [dashboard.snapshots, memberFilter, memberSearch]);

  const attentionCount =
    dashboard.counts.expiringWindow + dashboard.counts.expiredUnrenewed + dashboard.counts.inactive30d;
  const branchParam = branchId === null ? "all" : String(branchId);

  const maxHourly = Math.max(1, ...dashboard.attendance.hourly.map((h) => h.visits));
  const maxDaily = Math.max(1, ...dashboard.attendance.dailyTrend.map((d) => d.visits));

  const pageTitle =
    tab === "overview"
      ? "Front desk"
      : tab === "members"
      ? "Members"
      : tab === "signups"
      ? "Sign-ups"
      : tab === "attendance"
      ? "Attendance"
      : tab === "reminders"
      ? "Reminders"
      : "Staff & Branches";

  return (
    <div className="app">
      <aside className="sidebar">
        <a
          className="brand"
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            goTab("overview");
          }}
        >
          <TohldaLogo className="brand-logo" />
        </a>

        <nav className="nav" aria-label="Primary">
          <button
            type="button"
            className={`nav-link${tab === "overview" ? " is-active" : ""}`}
            onClick={() => goTab("overview")}
          >
            <span className="nav-long">Front desk</span>
            <span className="nav-short">Desk</span>
          </button>
          <button
            type="button"
            className={`nav-link${tab === "members" ? " is-active" : ""}`}
            onClick={() => goTab("members")}
          >
            <span>Members</span>
            <span className="nav-count tabular">{dashboard.counts.total}</span>
          </button>
          <button
            type="button"
            className={`nav-link${tab === "signups" ? " is-active" : ""}`}
            onClick={() => goTab("signups")}
            aria-label={signupOpen > 0 ? `Sign-ups, ${signupOpen} waiting` : undefined}
          >
            <span>Sign-ups</span>
            {signupOpen > 0 && (
              <span className="nav-count tabular" aria-hidden="true">
                {signupOpen}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`nav-link${tab === "attendance" ? " is-active" : ""}`}
            onClick={() => goTab("attendance")}
          >
            <span className="nav-long">Attendance</span>
            <span className="nav-short">Visits</span>
            <span className="nav-count tabular">{dashboard.attendance.todayTotal}</span>
          </button>
          <button
            type="button"
            className={`nav-link${tab === "reminders" ? " is-active" : ""}`}
            onClick={() => goTab("reminders")}
          >
            <span className="nav-long">Reminders</span>
            <span className="nav-short">Remind</span>
            {attentionCount > 0 && <span className="nav-count tabular">{attentionCount}</span>}
          </button>
          {user.role === "admin" && (
            <button
              type="button"
              className={`nav-link${tab === "staff" ? " is-active" : ""}`}
              onClick={() => goTab("staff")}
            >
              <span className="nav-long">Staff &amp; Branches</span>
              <span className="nav-short">Staff</span>
            </button>
          )}
        </nav>
        <div className="visually-hidden" role="status" aria-live="polite">
          {signupAnnounce}
        </div>

        <div className="sidebar-footer">
          <div className="session-meta">
            <span className="session-name">{user.fullName}</span>
            <span className="session-role">
              {user.role === "admin" ? "Admin · All Branches" : `Front-Desk · ${user.branchName ?? "Branch"}`}
            </span>
          </div>
          <button
            type="button"
            className="theme-toggle"
            style={{ marginTop: 0 }}
            onClick={() => setShowAccount(true)}
            aria-haspopup="dialog"
          >
            <span>Account</span>
          </button>
          <button type="button" className="theme-toggle" style={{ marginTop: 0 }} onClick={toggleTheme}>
            <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
          <button type="button" className="theme-toggle" style={{ marginTop: 0 }} onClick={handleLogout}>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <form className="checkin-bar" onSubmit={handleCheckin}>
            <label className="visually-hidden" htmlFor="quick-checkin-input">
              Member name or code
            </label>
            <div className="checkin-input-wrap">
              <input
                ref={checkinRef}
                id="quick-checkin-input"
                type="text"
                list="member-list"
                value={checkinQuery}
                onChange={(e) => setCheckinQuery(e.target.value)}
                placeholder="Check in member name or code"
                autoComplete="off"
                autoCorrect="off"
                enterKeyHint="done"
                required
              />
              <kbd className="kbd-hint" aria-hidden="true">
                /
              </kbd>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Check in
            </button>
          </form>

          <button
            type="button"
            className="btn btn-secondary new-member"
            onClick={() => {
              setRegForm((f) => ({ ...f, branchId: branchId ?? branches[0]?.id ?? 1 }));
              setShowRegister(true);
            }}
          >
            New member
          </button>

          <datalist id="member-list">
            {dashboard.snapshots.map((m) => (
              <option key={m.id} value={m.memberCode}>
                {m.fullName} ({m.branchName})
              </option>
            ))}
          </datalist>
        </header>

        <main className="shell" id="main">
          <div className="branch-bar">
            <div>
              <h1 className="page-title">{pageTitle}</h1>
              <p className="page-date tabular">{formatShortDate(todayDateStr)}</p>
            </div>

            <div className="branch-pills">
              {user.role === "admin" ? (
                <>
                  <button
                    type="button"
                    className={`branch-pill${branchId === null ? " is-active" : ""}`}
                    onClick={() => refreshAll(null)}
                  >
                    All branches (Combined)
                  </button>
                  {branches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`branch-pill${branchId === b.id ? " is-active" : ""}`}
                      onClick={() => refreshAll(b.id)}
                    >
                      {b.name}
                    </button>
                  ))}
                </>
              ) : (
                <span className="pill-tag">{user.branchName ?? "Assigned branch"}</span>
              )}
              <a
                className="btn btn-secondary btn-sm"
                href={`/api/export?type=${tab === "attendance" ? "attendance" : "members"}&branch=${branchParam}`}
              >
                Export CSV
              </a>
            </div>
          </div>

          {notice && (
            <div
              className={`notice notice-${notice.type}`}
              role={notice.type === "error" ? "alert" : "status"}
            >
              <p className="notice-text">{notice.message}</p>
              <div className="notice-actions">
                {notice.member && isDueForRenewal(notice.member.state) && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setRenewTarget(notice.member ?? null);
                      setRenewPlan(notice.member?.planType ?? "monthly");
                    }}
                  >
                    Renew now
                  </button>
                )}
                {notice.member && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openDrawer(notice.member!.id)}
                  >
                    View member
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {tab === "overview" && (
            <>
              <section className="stat-strip" aria-label="Membership status summary">
                <div className="stat-tile">
                  <div className="stat-label">
                    <span>Active memberships</span>
                    <span className="pill-tag is-ok">Valid</span>
                  </div>
                  <div className="stat-value">{dashboard.counts.activeValid}</div>
                  <div className="stat-sub">
                    {dashboard.counts.activeMonthly} monthly · {dashboard.counts.activeAnnual} annual
                  </div>
                </div>

                <div className="stat-tile">
                  <div className="stat-label">
                    <span>Expiring (7d &amp; 3d)</span>
                    <span className="pill-tag is-warn">Due soon</span>
                  </div>
                  <div className="stat-value">{dashboard.counts.expiringWindow}</div>
                  <div className="stat-sub">
                    {dashboard.counts.expiring7d} in 4-7d · {dashboard.counts.expiring3d} in 1-3d ·{" "}
                    {dashboard.counts.expiresToday} today
                  </div>
                </div>

                <div className="stat-tile">
                  <div className="stat-label">
                    <span>Expired unrenewed</span>
                    <span className="pill-tag is-danger">Follow up</span>
                  </div>
                  <div className="stat-value">{dashboard.counts.expiredUnrenewed}</div>
                  <div className="stat-sub">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 0, height: "auto" }}
                      onClick={() => {
                        setMemberFilter("expired");
                        goTab("members");
                      }}
                    >
                      View expired list →
                    </button>
                  </div>
                </div>

                <div className="stat-tile">
                  <div className="stat-label">
                    <span>Inactive (30+ days)</span>
                    <span className="pill-tag is-urgent">Win-back</span>
                  </div>
                  <div className="stat-value">{dashboard.counts.inactive30d}</div>
                  <div className="stat-sub">
                    {dashboard.counts.newThisMonth} new this mo · {dashboard.counts.returningMembers} returning
                  </div>
                </div>
              </section>

              {user.role === "admin" && branchId === null && dashboard.branchBreakdown.length > 1 && (
                <section className="branch-grid" aria-label="Branch breakdown">
                  {dashboard.branchBreakdown.map((b) => (
                    <div key={b.branchId} className="panel-card">
                      <div className="branch-bar" style={{ marginBottom: 10 }}>
                        <div>
                          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{b.branchName}</h2>
                          <p className="row-sub tabular">
                            {plural(b.totalMembers, "member")} · {plural(b.todayCheckins, "visit")} today
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => refreshAll(b.branchId)}
                        >
                          Open branch
                        </button>
                      </div>
                      <div className="row-btns">
                        <span className="pill-tag is-ok">{b.activeValid} active</span>
                        <span className="pill-tag is-warn">{b.expiringSoon} expiring</span>
                        <span className="pill-tag is-danger">{b.expired} expired</span>
                        <span className="pill-tag is-urgent">{b.inactive30d} inactive 30d+</span>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              <section className="branch-grid">
                <div className="panel-card">
                  <div className="branch-bar" style={{ marginBottom: 8 }}>
                    <div>
                      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Today&apos;s customer traffic</h2>
                      <p className="row-sub tabular">{plural(dashboard.attendance.todayTotal, "check-in")} today</p>
                    </div>
                  </div>
                  <div
                    className="mini-bars"
                    style={{ gridTemplateColumns: `repeat(${dashboard.attendance.hourly.length}, minmax(0, 1fr))` }}
                  >
                    {dashboard.attendance.hourly.map((h) => {
                      const pct = h.visits === 0 ? 0 : Math.max(10, Math.round((h.visits / maxHourly) * 100));
                      return (
                        <div key={h.hour} className="mini-bar-col">
                          <span className="mini-bar-num">{h.visits > 0 ? h.visits : ""}</span>
                          <div className="mini-bar-track">
                            <div
                              className={`mini-bar-fill${h.visits === 0 ? " is-zero" : ""}`}
                              style={{ height: `${pct}%` }}
                            />
                          </div>
                          <span className="mini-bar-lbl">{h.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="panel-card">
                  <div className="branch-bar" style={{ marginBottom: 8 }}>
                    <div>
                      <h2 style={{ fontSize: 15, fontWeight: 600 }}>7-day daily attendance</h2>
                      <p className="row-sub">Check-in trend over the last 7 days</p>
                    </div>
                  </div>
                  <div className="mini-bars" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
                    {dashboard.attendance.dailyTrend.map((d) => {
                      const pct = d.visits === 0 ? 0 : Math.max(12, Math.round((d.visits / maxDaily) * 100));
                      return (
                        <div key={d.date} className="mini-bar-col">
                          <span className="mini-bar-num">{d.visits}</span>
                          <div className="mini-bar-track">
                            <div
                              className={`mini-bar-fill is-ok${d.visits === 0 ? " is-zero" : ""}`}
                              style={{ height: `${pct}%` }}
                            />
                          </div>
                          <span className="mini-bar-lbl">{d.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section className="branch-grid">
                <div className="panel-card">
                  <div className="branch-bar" style={{ marginBottom: 12 }}>
                    <div>
                      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Due for renewal &amp; expired</h2>
                      <p className="row-sub">Flagged at 7 days, 3 days, expiration day, and past due</p>
                    </div>
                    <span className="pill-tag is-danger">{plural(dashboard.queues.dueForRenewal.length, "member")}</span>
                  </div>
                  <div className="row-list">
                    {dashboard.queues.dueForRenewal.length === 0 ? (
                      <p className="row-sub">All memberships are current.</p>
                    ) : (
                      dashboard.queues.dueForRenewal.slice(0, 8).map((m) => (
                        <div key={m.id} className="row-item">
                          <div className="row-main">
                            <div className="avatar-dot">{m.initials}</div>
                            <div className="row-text">
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: 0, height: "auto", fontWeight: 600 }}
                                onClick={() => openDrawer(m.id)}
                              >
                                {m.fullName}
                              </button>
                              <div className="row-sub tabular">
                                {m.memberCode} · {m.branchName} · Exp {formatShortDate(m.expiresOn)}
                              </div>
                            </div>
                          </div>
                          <div className="row-btns">
                            <span className={`pill-tag is-${stateTone(m.state)}`}>
                              {formatDaysBadge(m.daysRemaining)}
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setRenewTarget(m);
                                setRenewPlan(m.planType);
                              }}
                            >
                              Renew
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="panel-card">
                  <div className="branch-bar" style={{ marginBottom: 12 }}>
                    <div>
                      <h2 style={{ fontSize: 15, fontWeight: 600 }}>30-day inactive members</h2>
                      <p className="row-sub">Members with 30 or more days since their last check-in</p>
                    </div>
                    <span className="pill-tag is-urgent">{plural(dashboard.queues.inactive30d.length, "member")}</span>
                  </div>
                  <div className="row-list">
                    {dashboard.queues.inactive30d.length === 0 ? (
                      <p className="row-sub">No inactive members over 30 days.</p>
                    ) : (
                      dashboard.queues.inactive30d.slice(0, 8).map((m) => (
                        <div key={m.id} className="row-item">
                          <div className="row-main">
                            <div className="avatar-dot">{m.initials}</div>
                            <div className="row-text">
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: 0, height: "auto", fontWeight: 600 }}
                                onClick={() => openDrawer(m.id)}
                              >
                                {m.fullName}
                              </button>
                              <div className="row-sub tabular">
                                {m.branchName} · Last visit {formatShortDate(m.activityAnchorDate)}
                              </div>
                            </div>
                          </div>
                          <div className="row-btns">
                            <span className="pill-tag is-urgent">{m.daysSinceActivity}d absent</span>
                            {m.email && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => handleManualReminder(m, "inactive_30d")}
                              >
                                Email win-back
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </section>
            </>
          )}

          {tab === "members" && (
            <section className="panel-card">
              <div className="branch-bar" style={{ marginBottom: 14 }}>
                <div className="branch-pills">
                  {(
                    [
                      ["all", "All", dashboard.counts.total],
                      ["active", "Active", dashboard.counts.activeValid - dashboard.counts.expiringWindow],
                      ["expiring", "Expiring ≤7d", dashboard.counts.expiringWindow],
                      ["expired", "Expired", dashboard.counts.expiredUnrenewed],
                      ["inactive", "Inactive 30d+", dashboard.counts.inactive30d],
                      ["returning", "Returning", dashboard.counts.returningMembers],
                    ] as Array<[MemberFilter, string, number]>
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      className={`branch-pill${memberFilter === key ? " is-active" : ""}`}
                      onClick={() => setMemberFilter(key)}
                    >
                      {label} <span className="tabular">({Math.max(0, count)})</span>
                    </button>
                  ))}
                </div>

                <input
                  type="search"
                  aria-label="Filter members"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Filter by name, code, phone, branch"
                  style={{
                    fontSize: 16,
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--line-strong)",
                    background: "var(--bg)",
                    color: "var(--text)",
                    width: "min(280px, 100%)",
                  }}
                />
              </div>

              <div className="table-scroll">
                <table className="simple-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Branch &amp; Plan</th>
                      <th>Cycle Dates</th>
                      <th>Status</th>
                      <th>Last Visit</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="row-sub" style={{ textAlign: "center", padding: 24 }}>
                          No members match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredMembers.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <div className="row-main">
                              <div className="avatar-dot">{m.initials}</div>
                              <div className="row-text">
                                <div className="row-title">{m.fullName}</div>
                                <div className="row-sub tabular">
                                  {m.memberCode}
                                  {m.phone ? ` · ${m.phone}` : ""}
                                  {m.email ? ` · ${m.email}` : ""}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="row-btns">
                              <span className="pill-tag">{m.branchName}</span>
                              <span className="pill-tag">{m.planType === "annual" ? "Annual" : "Monthly"}</span>
                            </div>
                          </td>
                          <td className="tabular">
                            <div>
                              {formatShortDate(m.startsOn)} → {formatShortDate(m.expiresOn)}
                            </div>
                            <div className="row-sub">Joined {formatShortDate(m.joinedOn)}</div>
                          </td>
                          <td>
                            <span className={`pill-tag is-${stateTone(m.state)}`}>
                              {stateLabel(m.state)} · {formatDaysBadge(m.daysRemaining)}
                            </span>
                          </td>
                          <td className="tabular">
                            <div>{m.lastCheckinAt ? formatShortDate(m.lastCheckinAt) : "Never"}</div>
                            <div className="row-sub">
                              {plural(m.totalCheckins, "visit")}
                              {m.isInactive30Days ? ` · ${m.daysSinceActivity}d inactive` : ""}
                            </div>
                          </td>
                          <td>
                            <div className="row-btns">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => quickCheckinCode(m.memberCode)}
                              >
                                Check in
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setRenewTarget(m);
                                  setRenewPlan(m.planType);
                                }}
                              >
                                Renew
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditModal(m)}>
                                Edit
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDrawer(m.id)}>
                                History
                              </button>
                              {user.role === "admin" && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm tone-danger"
                                  onClick={() => handleDeleteMember(m)}
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === "signups" && (
            <SignupQueue
              requests={signups}
              error={signupError}
              slow={signupSlow}
              showClosed={showClosed}
              showBranch={user.role === "admin"}
              onToggleClosed={() => setShowClosed((v) => !v)}
              onRetry={() => loadSignups()}
              onOpen={setTicket}
              onOpenMember={openDrawer}
            />
          )}

          {tab === "attendance" && (
            <section className="panel-card">
              <div className="branch-bar" style={{ marginBottom: 14 }}>
                <div>
                  <h2 style={{ fontSize: 16, fontWeight: 600 }}>Today&apos;s attendance log</h2>
                  <p className="row-sub tabular">{plural(dashboard.todayCheckins.length, "check-in")} recorded today</p>
                </div>
                <a className="btn btn-secondary btn-sm" href={`/api/export?type=attendance&branch=${branchParam}`}>
                  Export Attendance CSV
                </a>
              </div>
              <div className="table-scroll">
                <table className="simple-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Member</th>
                      <th>Code</th>
                      <th>Branch</th>
                      <th>Profile</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.todayCheckins.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="row-sub" style={{ textAlign: "center", padding: 24 }}>
                          No check-ins yet today. Use the top bar to check members in.
                        </td>
                      </tr>
                    ) : (
                      dashboard.todayCheckins.map((log) => (
                        <tr key={log.id}>
                          <td className="tabular">{log.checkedInAt.slice(11, 16)}</td>
                          <td>{log.fullName}</td>
                          <td className="tabular">{log.memberCode}</td>
                          <td>
                            <span className="pill-tag">{log.branchName}</span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => openDrawer(log.memberId)}
                            >
                              History
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === "reminders" && (
            <>
              <section className="panel-card">
                <div className="branch-bar">
                  <div>
                    <h2 style={{ fontSize: 16, fontWeight: 600 }}>Free email reminders &amp; Vercel daily cron</h2>
                    <p className="row-sub">
                      Checks 7-day, 3-day, and expiration-day alerts plus 30-day inactive members idempotently.
                    </p>
                  </div>
                  <div className="row-btns">
                    <span className={`pill-tag ${emailLive ? "is-ok" : "is-warn"}`}>
                      Email (Resend free tier): {emailLive ? "Live" : "Preview outbox"}
                    </span>
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={handleRunReminders}>
                      Run reminder check now
                    </button>
                  </div>
                </div>
              </section>

              <section className="branch-grid">
                {templates.map((tpl, idx) => (
                  <div key={tpl.triggerType} className="panel-card">
                    <div className="branch-bar" style={{ marginBottom: 10 }}>
                      <div>
                        <h3 style={{ fontSize: 14, fontWeight: 600 }}>{tpl.label}</h3>
                        <p className="row-sub tabular">{tpl.triggerType}</p>
                      </div>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={tpl.isEnabled}
                          disabled={user.role !== "admin"}
                          onChange={(e) => {
                            const next = [...templates];
                            next[idx] = { ...tpl, isEnabled: e.target.checked };
                            setTemplates(next);
                          }}
                        />
                        Enabled
                      </label>
                    </div>
                    <div className="form-field" style={{ marginBottom: 10 }}>
                      <label htmlFor={`${fid}-tpl-${tpl.triggerType}-subject`}>Subject</label>
                      <input id={`${fid}-tpl-${tpl.triggerType}-subject`}
                        type="text"
                        value={tpl.subject}
                        disabled={user.role !== "admin"}
                        onChange={(e) => {
                          const next = [...templates];
                          next[idx] = { ...tpl, subject: e.target.value };
                          setTemplates(next);
                        }}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`${fid}-tpl-${tpl.triggerType}-body`}>Message body</label>
                      <textarea id={`${fid}-tpl-${tpl.triggerType}-body`}
                        value={tpl.bodyTemplate}
                        disabled={user.role !== "admin"}
                        onChange={(e) => {
                          const next = [...templates];
                          next[idx] = { ...tpl, bodyTemplate: e.target.value };
                          setTemplates(next);
                        }}
                      />
                    </div>
                    {user.role === "admin" && (
                      <div style={{ marginTop: 10, display: "flex", justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => handleSaveTemplate(tpl)}
                        >
                          Save template
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </section>

              <section className="panel-card">
                <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Dispatch log</h2>
                <div className="table-scroll">
                  <table className="simple-table">
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Member</th>
                        <th>Branch</th>
                        <th>Trigger</th>
                        <th>Recipient</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dispatches.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="row-sub" style={{ textAlign: "center", padding: 20 }}>
                            No reminders dispatched yet. Click &quot;Run reminder check now&quot;.
                          </td>
                        </tr>
                      ) : (
                        dispatches.map((d) => (
                          <tr key={d.id}>
                            <td className="tabular">{d.dispatchedAt}</td>
                            <td>{d.fullName}</td>
                            <td>
                              <span className="pill-tag">{d.branchName}</span>
                            </td>
                            <td className="tabular">{d.triggerType}</td>
                            <td className="row-sub">{d.recipient}</td>
                            <td>
                              <span className={`pill-tag ${d.deliveryStatus === "sent_live" ? "is-ok" : "is-warn"}`}>
                                {d.deliveryStatus}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {tab === "staff" && user.role === "admin" && (
            <>
              <section className="panel-card">
                <div className="branch-bar">
                  <div>
                    <h2 style={{ fontSize: 16, fontWeight: 600 }}>Backups &amp; Exports</h2>
                    <p className="row-sub">
                      Download a full JSON snapshot of branches, staff, members, cycles, and attendance logs anytime.
                    </p>
                  </div>
                  <div className="row-btns">
                    <a className="btn btn-primary btn-sm" href="/api/backup">
                      Download JSON Backup
                    </a>
                    <a className="btn btn-secondary btn-sm" href="/api/export?type=members&branch=all">
                      Export All Members CSV
                    </a>
                  </div>
                </div>
              </section>

              <section className="panel-card">
                <KioskSection api={api} user={user} branches={branches} onNotice={setNotice} />
              </section>

              <section className="branch-grid">
                <div className="panel-card">
                  <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Gym Branches (2 locations)</h2>
                  <div className="row-list">
                    {branches.map((b, idx) => (
                      <div key={b.id} className="row-item" style={{ flexDirection: "column", gap: 8 }}>
                        <div className="form-2col" style={{ width: "100%" }}>
                          <div className="form-field">
                            <label htmlFor={`${fid}-branch-${b.id}-name`}>Branch {b.id} name</label>
                            <input id={`${fid}-branch-${b.id}-name`}
                              type="text"
                              value={b.name}
                              onChange={(e) => {
                                const next = [...branches];
                                next[idx] = { ...b, name: e.target.value };
                                setBranches(next);
                              }}
                            />
                          </div>
                          <div className="form-field">
                            <label htmlFor={`${fid}-branch-${b.id}-address`}>Address or floor</label>
                            <input id={`${fid}-branch-${b.id}-address`}
                              type="text"
                              value={b.address}
                              onChange={(e) => {
                                const next = [...branches];
                                next[idx] = { ...b, address: e.target.value };
                                setBranches(next);
                              }}
                            />
                          </div>
                        </div>
                        <div style={{ alignSelf: "flex-end" }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busy}
                            onClick={() => handleRenameBranch(b)}
                          >
                            Save branch
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="panel-card">
                  <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Add Admin or Front-Desk Staff</h2>
                  <form className="form-2col" onSubmit={handleCreateStaff}>
                    <div className="form-field is-full">
                      <label htmlFor={`${fid}-full-name-0`}>Full name</label>
                      <input id={`${fid}-full-name-0`}
                        type="text"
                        required
                        value={staffForm.fullName}
                        onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
                        placeholder="Front Desk Staff Name"
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`${fid}-email-0`}>Email</label>
                      <input id={`${fid}-email-0`}
                        type="email"
                        required
                        value={staffForm.email}
                        onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                        placeholder="staff@tohlda.ph"
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`${fid}-staff-password`}>Password (10 or more characters)</label>
                      <input id={`${fid}-staff-password`}
                        type="password"
                        required
                        minLength={10}
                        value={staffForm.password}
                        onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`${fid}-role-0`}>Role</label>
                      <select id={`${fid}-role-0`}
                        value={staffForm.role}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, role: e.target.value === "admin" ? "admin" : "staff" })
                        }
                      >
                        <option value="staff">Front-Desk Staff (Single Branch)</option>
                        <option value="admin">Admin (All Branches)</option>
                      </select>
                    </div>
                    {staffForm.role === "staff" && (
                      <div className="form-field">
                        <label htmlFor={`${fid}-assigned-branch-0`}>Assigned branch</label>
                        <select id={`${fid}-assigned-branch-0`}
                          value={staffForm.branchId}
                          onChange={(e) => setStaffForm({ ...staffForm, branchId: Number(e.target.value) })}
                        >
                          {branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="form-field is-full" style={{ alignItems: "flex-end" }}>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                        Create staff login
                      </button>
                    </div>
                  </form>
                </div>
              </section>

              <section className="panel-card">
                <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Staff accounts</h2>
                <div className="table-scroll">
                  <table className="simple-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role &amp; Access</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {staff.map((acc) => (
                        <tr key={acc.id}>
                          <td>{acc.fullName}</td>
                          <td className="row-sub">{acc.email}</td>
                          <td>
                            <span className="pill-tag">
                              {acc.role === "admin" ? "Admin · All Branches" : `Staff · ${acc.branchName ?? "Unassigned"}`}
                            </span>
                          </td>
                          <td>
                            <span className={`pill-tag ${acc.isActive ? "is-ok" : "is-danger"}`}>
                              {acc.isActive ? "Active" : "Disabled"}
                            </span>
                          </td>
                          <td>
                            {acc.id !== user.id ? (
                              <div className="row-btns staff-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={busy}
                                  onClick={() => handleToggleStaff(acc)}
                                >
                                  {acc.isActive ? "Disable" : "Enable"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setResetTarget(acc)}
                                >
                                  Reset password
                                </button>
                              </div>
                            ) : (
                              <span className="row-sub">You</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {showRegister && (
        <Dialog title="Register new member" onClose={() => setShowRegister(false)}>
            <form className="form-2col" onSubmit={handleRegister}>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-full-name-1`}>Full name</label>
                <input id={`${fid}-full-name-1`}
                  type="text"
                  required
                  value={regForm.fullName}
                  onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                  placeholder="Juan Dela Cruz"
                />
              </div>
              {user.role === "admin" && (
                <div className="form-field">
                  <label htmlFor={`${fid}-branch-0`}>Branch</label>
                  <select id={`${fid}-branch-0`}
                    value={regForm.branchId}
                    onChange={(e) => setRegForm({ ...regForm, branchId: Number(e.target.value) })}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-field">
                <label htmlFor={`${fid}-membership-plan-0`}>Membership plan</label>
                <select id={`${fid}-membership-plan-0`}
                  value={regForm.planType}
                  onChange={(e) =>
                    setRegForm({ ...regForm, planType: e.target.value === "annual" ? "annual" : "monthly" })
                  }
                >
                  <option value="monthly">Monthly (+1 month)</option>
                  <option value="annual">Annual (+1 year)</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-mobile-number-0`}>Mobile number</label>
                <input id={`${fid}-mobile-number-0`}
                  type="tel"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  placeholder="09171234567"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-email-address-for-remind-0`}>Email address (for reminders)</label>
                <input id={`${fid}-email-address-for-remind-0`}
                  type="email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="member@example.ph"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-start-date-0`}>Start date</label>
                <input id={`${fid}-start-date-0`}
                  type="date"
                  required
                  value={regForm.startsOn}
                  onChange={(e) => setRegForm({ ...regForm, startsOn: e.target.value })}
                />
              </div>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-notes-0`}>Notes</label>
                <input id={`${fid}-notes-0`}
                  type="text"
                  value={regForm.notes}
                  onChange={(e) => setRegForm({ ...regForm, notes: e.target.value })}
                  placeholder="Locker number or fitness notes"
                />
              </div>
              <div className="form-field is-full" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowRegister(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Save member
                </button>
              </div>
            </form>
        </Dialog>
      )}

      {editTarget && (
        <Dialog title={`Edit member · ${editTarget.memberCode}`} onClose={() => setEditTarget(null)}>
            <form className="form-2col" onSubmit={handleEditSave}>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-full-name-2`}>Full name</label>
                <input id={`${fid}-full-name-2`}
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                />
              </div>
              {user.role === "admin" && (
                <div className="form-field is-full">
                  <label htmlFor={`${fid}-branch-1`}>Branch</label>
                  <select id={`${fid}-branch-1`}
                    value={editForm.branchId}
                    onChange={(e) => setEditForm({ ...editForm, branchId: Number(e.target.value) })}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-field">
                <label htmlFor={`${fid}-phone-0`}>Phone</label>
                <input id={`${fid}-phone-0`}
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-email-1`}>Email</label>
                <input id={`${fid}-email-1`}
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                />
              </div>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-notes-1`}>Notes</label>
                <input id={`${fid}-notes-1`}
                  type="text"
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                />
              </div>
              <div className="form-field is-full" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Save changes
                </button>
              </div>
            </form>
        </Dialog>
      )}

      {drawerDetail && (
        <Dialog
          title={drawerDetail.snapshot.fullName}
          subtitle={`${drawerDetail.snapshot.memberCode} · ${drawerDetail.snapshot.branchName}`}
          onClose={() => setDrawerDetail(null)}
          layerClassName="drawer-layer"
          backdropStyle={{ placeItems: "stretch", justifyItems: "end", padding: 0 }}
          boxStyle={{ width: "min(480px, 100vw)", maxHeight: "100dvh", height: "100dvh", borderRadius: 0 }}
        >

            <div className="row-btns">
              <span className={`pill-tag is-${stateTone(drawerDetail.snapshot.state)}`}>
                {stateLabel(drawerDetail.snapshot.state)} · {formatDaysBadge(drawerDetail.snapshot.daysRemaining)}
              </span>
              <span className="pill-tag">{drawerDetail.snapshot.planType}</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setRenewTarget(drawerDetail.snapshot);
                  setRenewPlan(drawerDetail.snapshot.planType);
                }}
              >
                Renew
              </button>
            </div>

            <div className="pin-row">
              <div className="pin-row-text">
                <h3 style={{ fontSize: 13, fontWeight: 600 }}>Check-in PIN</h3>
                <p className="row-sub">
                  {pinConfirm ? "This replaces the old PIN. Continue?" : "Used at the gym kiosk with the member code."}
                </p>
              </div>
              {pinConfirm ? (
                <div className="row-btns">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={pinBusy}
                    onClick={() => handleIssuePin(drawerDetail.snapshot)}
                  >
                    {pinBusy ? "Issuing" : "Issue PIN"}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPinConfirm(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPinConfirm(true)}>
                  Issue new PIN
                </button>
              )}
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Membership cycles</h3>
              <div className="row-list">
                {drawerDetail.cycles.map((c) => (
                  <div key={c.id} className="row-item">
                    <div>
                      <div className="row-title">
                        {c.is_renewal ? "Renewal" : "Registration"} · {c.plan_type}
                      </div>
                      <div className="row-sub tabular">
                        {formatShortDate(c.starts_on)} → {formatShortDate(c.expires_on)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                Recent attendance ({plural(drawerDetail.snapshot.totalCheckins, "visit")})
              </h3>
              <div className="row-list">
                {drawerDetail.attendance.length === 0 ? (
                  <p className="row-sub">No visits yet.</p>
                ) : (
                  drawerDetail.attendance.slice(0, 8).map((a) => (
                    <div key={a.id} className="row-item">
                      <span className="tabular" style={{ fontSize: 13 }}>
                        {a.checked_in_at}
                      </span>
                      <span className="pill-tag">{a.branch_name}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
        </Dialog>
      )}

      {renewTarget && (
        <Dialog title={`Renew · ${renewTarget.fullName}`} onClose={() => setRenewTarget(null)}>
            <p className="row-sub tabular">
              Current expiry: {formatShortDate(renewTarget.expiresOn)} ({formatDaysBadge(renewTarget.daysRemaining)})
            </p>
            <form className="form-2col" onSubmit={handleRenew}>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-extend-membership-by-0`}>Extend membership by</label>
                <select id={`${fid}-extend-membership-by-0`}
                  value={renewPlan}
                  onChange={(e) => setRenewPlan(e.target.value === "annual" ? "annual" : "monthly")}
                >
                  <option value="monthly">Monthly (+1 month)</option>
                  <option value="annual">Annual (+1 year)</option>
                </select>
              </div>
              <div className="form-field is-full" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setRenewTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Confirm renewal
                </button>
              </div>
            </form>
        </Dialog>
      )}

      {showAccount && (
        <Dialog title="Account" onClose={() => setShowAccount(false)} className="account-dialog">
          <div className="account-meta">
            <p className="row-title">{user.fullName}</p>
            <p className="row-sub">
              {user.role === "admin" ? "Admin, all branches" : `Front desk, ${user.branchName ?? "your branch"}`}
            </p>
          </div>
          <div className="row-btns">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setShowAccount(false);
                setShowPassword(true);
              }}
              data-autofocus
            >
              Change password
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleLogout}>
              Sign out
            </button>
          </div>
          {user.role === "admin" ? (
            <p className="row-sub">Set up the gym kiosk from Staff &amp; Branches.</p>
          ) : (
            <KioskSection api={api} user={user} branches={branches} onNotice={setNotice} />
          )}
        </Dialog>
      )}

      {showPassword && (
        <ChangePasswordDialog
          api={api}
          onClose={() => setShowPassword(false)}
          onDone={() => {
            setShowPassword(false);
            setNotice({ type: "success", message: "Password changed. Use the new one next time you sign in." });
          }}
        />
      )}

      {resetTarget && (
        <ResetPasswordDialog
          api={api}
          account={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={() => {
            const name = resetTarget.fullName;
            setResetTarget(null);
            setNotice({ type: "success", message: `Password reset for ${name}.` });
          }}
        />
      )}

      {ticket && (
        <SignupTicketDialog
          key={ticket.id}
          ticket={ticket}
          api={api}
          todayDateStr={todayDateStr}
          showBranch={user.role === "admin"}
          myName={user.fullName}
          onClose={() => setTicket(null)}
          onReviewed={(t) => {
            setTicket(t);
            setSignups((list) => list?.map((r) => (r.id === t.id ? t : r)) ?? list);
          }}
          onApproved={handleSignupApproved}
          onDeclined={handleSignupDeclined}
        />
      )}

      {pinReveal && <PinDialog reveal={pinReveal} onClose={() => setPinReveal(null)} />}
    </div>
  );
}

type ApiFn = <T extends { error?: string }>(
  url: string,
  init?: RequestInit,
) => Promise<{ res: { ok: boolean; status: number }; data: T }>;

const dialogStack: symbol[] = [];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal shell with a focus trap. Escape closes it without reaching the
 * window-level shortcut handler, so a dialog opened from the drawer keeps the drawer open.
 */
function Dialog({
  title,
  onClose,
  children,
  className,
  subtitle,
  layerClassName = "dialog-layer",
  backdropStyle,
  boxStyle,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  subtitle?: string;
  layerClassName?: string;
  backdropStyle?: CSSProperties;
  boxStyle?: CSSProperties;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const token = Symbol("dialog");
    dialogStack.push(token);
    const isTop = () => dialogStack[dialogStack.length - 1] === token;
    // Capture phase so Escape closes only the topmost dialog, even when focus fell to <body>.
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || !isTop()) return;
      e.stopImmediatePropagation();
      onCloseRef.current();
    }
    function onFocusIn(e: FocusEvent) {
      const box = boxRef.current;
      if (isTop() && box && e.target instanceof Node && !box.contains(e.target)) box.focus();
    }
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocusIn);
      dialogStack.splice(dialogStack.indexOf(token), 1);
    };
  }, []);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const box = boxRef.current;
    const target =
      box?.querySelector<HTMLElement>("[data-autofocus]") ?? box?.querySelector<HTMLElement>(FOCUSABLE) ?? box;
    target?.focus();
    return () => {
      const fallback = document.getElementById("quick-checkin-input");
      if (previous && previous.isConnected) previous.focus();
      else fallback?.focus();
    };
  }, []);

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab" || !boxRef.current) return;
    const items = Array.from(boxRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className={`modal-backdrop ${layerClassName}`} style={backdropStyle} onClick={onClose}>
      <div
        ref={boxRef}
        className={`modal-box${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={boxStyle}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="branch-bar">
          {subtitle ? (
            <div>
              <h2 id={titleId} style={{ fontSize: 17, fontWeight: 600 }}>
                {title}
              </h2>
              <p className="row-sub tabular">{subtitle}</p>
            </div>
          ) : (
            <h2 id={titleId} style={{ fontSize: 17, fontWeight: 600 }}>
              {title}
            </h2>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PinDialog({ reveal, onClose }: { reveal: PinReveal; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  async function copy() {
    setCopyError("");
    try {
      await navigator.clipboard.writeText(reveal.pin);
      setCopied(true);
    } catch {
      setCopyError("Could not copy. Select the PIN and copy it by hand.");
    }
  }

  function print() {
    document.body.classList.add("is-printing-pin");
    const done = () => {
      document.body.classList.remove("is-printing-pin");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  return (
    <Dialog title="Member PIN" onClose={onClose} className="pin-dialog">
      <div className="pin-card" id="pin-print-card">
        <p className="pin-member">{reveal.fullName}</p>
        <p className="pin-code tabular">{reveal.memberCode}</p>
        <p className="pin-value tabular" aria-label={`PIN ${reveal.pin.split("").join(" ")}`}>
          {reveal.pin}
        </p>
        <p className="pin-print-hint">Check in at the gym kiosk with your member code or phone number and this PIN.</p>
      </div>
      <p className="row-sub">Shown once. Give it to the member now. You can issue a new one any time.</p>
      {copyError && (
        <p className="form-error" role="alert">
          {copyError}
        </p>
      )}
      <div className="pin-actions">
        <button type="button" className="btn btn-primary" onClick={copy} data-autofocus>
          <span aria-live="polite">{copied ? "Copied" : "Copy PIN"}</span>
        </button>
        <button type="button" className="btn btn-secondary" onClick={print}>
          Print
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}

function ChangePasswordDialog({
  api,
  onClose,
  onDone,
}: {
  api: ApiFn;
  onClose: () => void;
  onDone: () => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (next.length < 10) {
      setError("The new password needs at least 10 characters.");
      return;
    }
    if (next !== confirm) {
      setError("The new passwords don't match.");
      return;
    }
    setSaving(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      if (!res.ok) {
        setError(data.error || "Could not change the password.");
        return;
      }
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog title="Change password" onClose={onClose}>
      <form className="form-2col" onSubmit={submit} noValidate>
        <div className="form-field is-full">
          <label htmlFor="pw-current">Current password</label>
          <input
            id="pw-current"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            data-autofocus
          />
        </div>
        <div className="form-field is-full">
          <label htmlFor="pw-new">New password</label>
          <input
            id="pw-new"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            aria-describedby="pw-new-hint"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <span id="pw-new-hint" className="field-hint">
            At least 10 characters.
          </span>
        </div>
        <div className="form-field is-full">
          <label htmlFor="pw-confirm">Confirm new password</label>
          <input
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        {error && (
          <p className="form-error is-full" role="alert">
            {error}
          </p>
        )}
        <div className="form-field is-full dialog-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || !current || !next || !confirm}>
            {saving ? "Saving" : "Change password"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ResetPasswordDialog({
  api,
  account,
  onClose,
  onDone,
}: {
  api: ApiFn;
  account: StaffAccount;
  onClose: () => void;
  onDone: () => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 10) {
      setError("The new password needs at least 10 characters.");
      return;
    }
    setSaving(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: account.id, password }),
      });
      if (!res.ok) {
        setError(data.error || "Could not reset the password.");
        return;
      }
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog title={`Reset password for ${account.fullName}`} onClose={onClose}>
      <p className="row-sub">Give the new password to {account.fullName} in person. They can change it after signing in.</p>
      <form className="form-2col" onSubmit={submit} noValidate>
        <div className="form-field is-full">
          <label htmlFor="reset-pw">New password</label>
          <input
            id="reset-pw"
            type="text"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="reset-pw-hint"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-autofocus
          />
          <span id="reset-pw-hint" className="field-hint">
            At least 10 characters.
          </span>
        </div>
        {error && (
          <p className="form-error is-full" role="alert">
            {error}
          </p>
        )}
        <div className="form-field is-full dialog-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || !password}>
            {saving ? "Saving" : "Reset password"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function KioskSection({
  api,
  user,
  branches,
  onNotice,
}: {
  api: ApiFn;
  user: SessionUser;
  branches: Branch[];
  onNotice: (n: NoticeState) => void;
}) {
  const router = useRouter();
  const isAdmin = user.role === "admin";
  const [branchChoice, setBranchChoice] = useState<string>(isAdmin ? "" : String(user.branchId ?? ""));
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const selectId = useId();

  async function enroll() {
    setEnrollError("");
    if (isAdmin && !branchChoice) {
      setEnrollError("Choose the branch this device belongs to.");
      return;
    }
    setEnrolling(true);
    try {
      const { res, data } = await api<{ error?: string; ok?: boolean }>("/api/kiosk/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isAdmin ? { branchId: Number(branchChoice) } : {}),
      });
      if (!res.ok) {
        setEnrollError(data.error || "Could not set up this device.");
        setEnrolling(false);
        return;
      }
      router.push("/checkin");
    } catch {
      setEnrolling(false);
    }
  }

  async function signOutAll() {
    setSigningOut(true);
    try {
      const { res, data } = await api<{ error?: string }>("/api/kiosk/enroll", { method: "DELETE" });
      if (!res.ok) {
        onNotice({ type: "error", message: data.error || "Could not sign out the kiosks." });
        return;
      }
      setConfirmSignOut(false);
      onNotice({ type: "success", message: "Signed out every kiosk. Set each one up again to resume check-ins." });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="kiosk-setup">
      <h2 className="kiosk-setup-title">Gym kiosk</h2>
      <p className="row-sub">
        The kiosk is a tablet or PC left on the gym floor where members check themselves in with their code and PIN.
        It shows only a first name and records the visit, nothing else.
      </p>
      <div className="kiosk-setup-row">
        {isAdmin ? (
          <div className="form-field">
            <label htmlFor={selectId}>Branch for this device</label>
            <select id={selectId} value={branchChoice} onChange={(e) => setBranchChoice(e.target.value)}>
              <option value="">Choose a branch</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <span className="pill-tag">{user.branchName ?? "Your branch"}</span>
        )}
        <button type="button" className="btn btn-primary btn-sm" onClick={enroll} disabled={enrolling}>
          {enrolling ? "Setting up" : "Set up this device as the check-in kiosk"}
        </button>
      </div>
      {enrollError && (
        <p className="form-error" role="alert">
          {enrollError}
        </p>
      )}
      {isAdmin && (
        <div className="kiosk-setup-row">
          {confirmSignOut ? (
            <div className="inline-confirm" role="group" aria-label="Confirm sign out of all kiosks">
              <span>Every kiosk stops working until staff set it up again. Continue?</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={signOutAll} disabled={signingOut}>
                {signingOut ? "Signing out" : "Sign out all kiosks"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmSignOut(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmSignOut(true)}>
              Sign out all kiosks
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Minutes since a Manila local "YYYY-MM-DD HH:MM:SS" timestamp, as "12 min ago". */
function timeAgo(manilaStamp: string, now: number = Date.now()): string {
  const iso = `${manilaStamp.replace(" ", "T")}+08:00`;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const mins = Math.max(0, Math.floor((now - then) / 60_000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

function planLabel(plan: "monthly" | "annual"): string {
  return plan === "annual" ? "Annual" : "Monthly";
}

function SignupPhoto({ request, size }: { request: SignupRequest; size: "thumb" | "large" }) {
  const [failed, setFailed] = useState(false);
  const src = request.hasPhoto
    ? `/api/signups/${request.id}/photo`
    : request.memberId
    ? `/api/members/${request.memberId}/photo`
    : null;
  if (!src || failed) {
    return (
      <div className={`signup-photo is-${size} is-empty`} aria-hidden="true">
        {computeInitials(request.fullName)}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`signup-photo is-${size}`}
      src={src}
      alt={`Photo of ${request.fullName}`}
      loading={size === "thumb" ? "lazy" : undefined}
      onError={() => setFailed(true)}
    />
  );
}

function SignupQueue({
  requests,
  error,
  slow,
  showClosed,
  showBranch,
  onToggleClosed,
  onRetry,
  onOpen,
  onOpenMember,
}: {
  requests: SignupRequest[] | null;
  error: string;
  slow: boolean;
  showClosed: boolean;
  showBranch: boolean;
  onToggleClosed: () => void;
  onRetry: () => void;
  onOpen: (r: SignupRequest) => void;
  onOpenMember: (memberId: number) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const open = (requests ?? []).filter((r) => r.status === "new" || r.status === "reviewing");
  const closed = (requests ?? []).filter((r) => r.status === "approved" || r.status === "declined");

  return (
    <section className="panel-card signup-queue" aria-labelledby="signup-heading">
      <div className="signup-head">
        <div className="signup-head-text">
          <h2 id="signup-heading" className="visually-hidden">
            Sign-ups
          </h2>
          <p className="row-sub">People who asked to join at the kiosk. Check the photo, then approve or decline.</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" aria-pressed={showClosed} onClick={onToggleClosed}>
          {showClosed ? "Hide closed" : "Show closed"}
        </button>
      </div>

      {error && (
        <div className="signup-error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {requests === null ? (
        !error && slow ? <p className="row-sub signup-loading">Loading sign-ups</p> : null
      ) : open.length === 0 ? (
        <div className="signup-empty">
          <p className="signup-empty-title">No one is waiting.</p>
          <p className="row-sub">New requests from the kiosk show up here.</p>
        </div>
      ) : (
        <ul className="signup-list" aria-label="Waiting sign-up requests, oldest first">
          {open.map((r, i) => (
            <li key={r.id}>
              <button
                type="button"
                className={`signup-row${i === 0 ? " is-oldest" : ""}`}
                onClick={() => onOpen(r)}
                data-signup-id={r.id}
              >
                <SignupPhoto request={r} size="thumb" />
                <span className="signup-row-text">
                  <span className="signup-row-name">{r.fullName}</span>
                  <span className="row-sub signup-row-contact">
                    {[r.phone, r.email].filter(Boolean).join(" · ") || "No contact given"}
                  </span>
                  <span className="signup-row-meta">
                    <span className={`pill-tag${r.status === "reviewing" ? " is-warn" : ""}`}>
                      {r.status === "reviewing" ? "In review" : "New"}
                    </span>
                    <span className="pill-tag">{planLabel(r.planInterest)}</span>
                    {showBranch && <span className="pill-tag">{r.branchName}</span>}
                  </span>
                </span>
                <span className="signup-row-age tabular">
                  {i === 0 && open.length > 1 ? "Oldest · " : ""}
                  {timeAgo(r.createdAt, now)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {showClosed && requests !== null && (
        <div className="signup-closed">
          <h3 className="signup-subtitle">Closed</h3>
          {closed.length === 0 ? (
            <p className="row-sub">Nothing closed yet.</p>
          ) : (
            <ul className="signup-closed-list">
              {closed.map((r) => (
                <li key={r.id} className="signup-closed-row">
                  <span className="signup-row-text">
                    <span className="signup-row-name">{r.fullName}</span>
                    <span className="row-sub">
                      {r.status === "approved" ? "Approved" : "Declined"}
                      {r.handledByName ? ` by ${r.handledByName}` : ""}
                      {r.handledAt ? ` · ${timeAgo(r.handledAt, now)}` : ""}
                      {showBranch ? ` · ${r.branchName}` : ""}
                    </span>
                    {r.status === "declined" && r.declineReason && (
                      <span className="row-sub signup-reason">Reason: {r.declineReason}</span>
                    )}
                  </span>
                  {r.status === "approved" && r.memberId ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenMember(r.memberId!)}>
                      View member
                    </button>
                  ) : (
                    <span className={`pill-tag${r.status === "declined" ? "" : " is-ok"}`}>
                      {r.status === "approved" ? "Approved" : "Declined"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function SignupTicketDialog({
  ticket,
  api,
  todayDateStr,
  showBranch,
  myName,
  onClose,
  onReviewed,
  onApproved,
  onDeclined,
}: {
  ticket: SignupRequest;
  api: ApiFn;
  todayDateStr: string;
  showBranch: boolean;
  myName: string;
  onClose: () => void;
  onReviewed: (t: SignupRequest) => void;
  onApproved: (t: SignupRequest, member: MemberSnapshot, pin: string) => void;
  onDeclined: (t: SignupRequest) => void;
}) {
  const [mode, setMode] = useState<"view" | "approve" | "decline" | "decline-confirm">("view");
  const [plan, setPlan] = useState<PlanType>(ticket.planInterest);
  const [startsOn, setStartsOn] = useState(todayDateStr);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ids = useId();
  const firstMode = useRef(true);

  useEffect(() => {
    if (firstMode.current) {
      firstMode.current = false;
      return;
    }
    document.querySelector<HTMLElement>(".signup-dialog [data-autofocus]")?.focus();
  }, [mode]);

  async function patch<T extends { error?: string }>(body: object) {
    setBusy(true);
    setError("");
    const result = await api<T>(`/api/signups/${ticket.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!result.res.ok && result.res.status !== 401) setError(result.data.error || "Could not update this request.");
    return result;
  }

  async function startReview() {
    const { res } = await patch<{ error?: string; ok?: boolean }>({ action: "review" });
    if (res.ok) onReviewed({ ...ticket, status: "reviewing", handledByName: myName });
  }

  async function approve(e: FormEvent) {
    e.preventDefault();
    const { res, data } = await patch<{ error?: string; member?: MemberSnapshot; pin?: string }>({
      action: "approve",
      planType: plan,
      startsOn,
    });
    if (res.ok && data.member && data.pin) onApproved(ticket, data.member, data.pin);
  }

  async function decline() {
    const { res } = await patch<{ error?: string; ok?: boolean }>({ action: "decline", reason: reason.trim() });
    if (res.ok) onDeclined(ticket);
  }

  return (
    <Dialog title={ticket.fullName} onClose={onClose} className="signup-dialog">
      <div className="signup-detail">
        <SignupPhoto request={ticket} size="large" />
        <dl className="signup-facts">
          <div>
            <dt>Asked</dt>
            <dd className="tabular">
              {timeAgo(ticket.createdAt)} · {ticket.createdAt.slice(0, 16)}
            </dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd className="tabular">{ticket.phone || "Not given"}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd className="signup-email">{ticket.email || "Not given"}</dd>
          </div>
          <div>
            <dt>Plan interest</dt>
            <dd>{planLabel(ticket.planInterest)}</dd>
          </div>
          {showBranch && (
            <div>
              <dt>Branch</dt>
              <dd>{ticket.branchName}</dd>
            </div>
          )}
          <div>
            <dt>Status</dt>
            <dd>
              {ticket.status === "reviewing"
                ? `In review${ticket.handledByName ? ` by ${ticket.handledByName === myName ? "you" : ticket.handledByName}` : ""}`
                : "New"}
            </dd>
          </div>
        </dl>
      </div>
      {ticket.note && (
        <div className="signup-note">
          <p className="signup-note-label">Note</p>
          <p>{ticket.note}</p>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {mode === "view" && (
        <div className="signup-actions">
          {ticket.status === "new" && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={startReview}>
              {busy ? "Starting" : "Start review"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost tone-danger"
            onClick={() => {
              setError("");
              setMode("decline");
            }}
          >
            Decline
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-autofocus
            onClick={() => {
              setError("");
              setMode("approve");
            }}
          >
            Approve
          </button>
        </div>
      )}

      {mode === "approve" && (
        <form className="signup-step" onSubmit={approve}>
          <div className="signup-step-fields">
            <div className="form-field">
              <label htmlFor={`${ids}-plan`}>Plan</label>
              <select
                id={`${ids}-plan`}
                value={plan}
                onChange={(e) => setPlan(e.target.value === "annual" ? "annual" : "monthly")}
                data-autofocus
              >
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor={`${ids}-start`}>Starts on</label>
              <input
                id={`${ids}-start`}
                type="date"
                value={startsOn}
                onChange={(e) => setStartsOn(e.target.value)}
              />
            </div>
          </div>
          <div className="signup-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setMode("view")}>
              Back
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Approving" : "Approve and add member"}
            </button>
          </div>
        </form>
      )}

      {(mode === "decline" || mode === "decline-confirm") && (
        <div className="signup-step">
          <div className="form-field">
            <label htmlFor={`${ids}-reason`}>Reason (optional)</label>
            <textarea
              id={`${ids}-reason`}
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              data-autofocus={mode === "decline" ? true : undefined}
              disabled={mode === "decline-confirm"}
            />
            <span className="row-sub tabular signup-count">{reason.length}/300</span>
          </div>
          {mode === "decline" ? (
            <div className="signup-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setMode("view")}>
                Back
              </button>
              <button type="button" className="btn btn-secondary tone-danger" onClick={() => setMode("decline-confirm")}>
                Decline
              </button>
            </div>
          ) : (
            <div className="signup-confirm">
              <p className="signup-confirm-text">Decline and delete the photo?</p>
              <div className="signup-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setMode("decline")}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={decline} data-autofocus>
                  {busy ? "Declining" : "Decline and delete"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
