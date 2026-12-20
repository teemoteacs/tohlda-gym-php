"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type CSSProperties } from "react";
import {
  type Branch,
  type DispatchLog,
  type MemberSnapshot,
  type MemberTier,
  type MessageTemplate,
  PLAN_OPTIONS,
  type PlanType,
  type SessionUser,
  type StaffAccount,
  type TriggerType,
  computeInitials,
  formatDaysBadge,
  formatShortDate,
  isCurrentlyValid,
  isDueForRenewal,
  memberTierLabel,
  parseMemberTier,
  parsePlanType,
  planLabel as domainPlanLabel,
  plural,
  stateLabel,
  stateTone,
} from "@/lib/domain";
import type { DashboardPayload, SignupRequest } from "@/lib/repository";
import { TohldaLogo } from "./Logo";
import { IconAttendance, IconDesk, IconMembers, IconReminders, IconSearch, IconSignups, IconStaff } from "./Icons";
import { SearchPalette } from "./SearchPalette";
import { SettingsMenu } from "./SettingsMenu";
import { StatusMark } from "./StatusMark";
import { MemberMark, OverflowMenu, lastVisitLabel, memberMark, memberStateSentence, needsRenewal, shortDay } from "./MemberBits";

type TabKey = "overview" | "members" | "signups" | "attendance" | "reminders" | "staff";
type MemberFilter = "all" | "attention" | "active" | "expiring" | "expired" | "inactive" | "returning";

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
  attendance: Array<{ id: number; checked_in_at: string; checked_out_at?: string; branch_name: string }>;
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
  const [showSearch, setShowSearch] = useState(false);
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

  const [renewSessions, setRenewSessions] = useState(10);
  const [regForm, setRegForm] = useState({
    branchId: initialBranchId ?? initialBranches[0]?.id ?? 1,
    fullName: "",
    phone: "",
    email: "",
    dateOfBirth: "",
    address: "",
    medicalConditions: "",
    allergies: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    memberTier: "member" as MemberTier,
    annualEnrolledOn: "",
    annualExpiresOn: "",
    consumableSessions: 10,
    waiverAccepted: true,
    planType: "monthly" as PlanType,
    startsOn: todayDateStr,
    notes: "",
  });

  const [editForm, setEditForm] = useState({
    branchId: initialBranches[0]?.id ?? 1,
    fullName: "",
    phone: "",
    email: "",
    dateOfBirth: "",
    address: "",
    medicalConditions: "",
    allergies: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    memberTier: "member" as MemberTier,
    annualEnrolledOn: "",
    annualExpiresOn: "",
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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSearch((v) => !v);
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
        dateOfBirth: "",
        address: "",
        medicalConditions: "",
        allergies: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
        memberTier: "member",
        annualEnrolledOn: "",
        annualExpiresOn: "",
        consumableSessions: 10,
        waiverAccepted: true,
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
        body: JSON.stringify({
          planType: renewPlan,
          consumableSessions: renewPlan === "consumable" ? renewSessions : undefined,
        }),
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
      dateOfBirth: m.dateOfBirth,
      address: m.address,
      medicalConditions: m.medicalConditions,
      allergies: m.allergies,
      emergencyContactName: m.emergencyContactName,
      emergencyContactPhone: m.emergencyContactPhone,
      memberTier: m.memberTier,
      annualEnrolledOn: m.annualEnrolledOn,
      annualExpiresOn: m.annualExpiresOn,
      notes: m.notes,
    });
  }

  async function handleCheckout(attendanceId: number) {
    setBusy(true);
    try {
      const { res, data } = await api<{ error?: string; checkedOutAt?: string }>(
        `/api/attendance/${attendanceId}/checkout`,
        { method: "POST" }
      );
      if (!res.ok) {
        setNotice({ type: "error", message: data.error || "Could not record time out." });
        return;
      }
      setNotice({ type: "success", message: `Recorded time out at ${data.checkedOutAt?.slice(11, 16) ?? "now"}.` });
      await refreshAll();
    } finally {
      setBusy(false);
    }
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
          : memberFilter === "attention"
          ? m.state !== "active"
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

  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const paletteTabs = [
    { key: "overview", label: "Front desk" },
    { key: "members", label: "Members" },
    { key: "signups", label: "Sign-ups" },
    { key: "attendance", label: "Attendance" },
    { key: "reminders", label: "Reminders" },
    ...(user.role === "admin" ? [{ key: "staff", label: "Staff and Branches" }] : []),
  ];

  return (
    <div className="app">
      {showSearch && (
        <SearchPalette
          Shell={Dialog}
          members={dashboard.snapshots}
          tabs={paletteTabs}
          showBranch={branchId === null && user.role === "admin"}
          onClose={() => setShowSearch(false)}
          onOpenMember={(id) => void openDrawer(id)}
          onGoTab={(key) => goTab(key as TabKey)}
        />
      )}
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

        <button
          type="button"
          className="nav-link side-search"
          onClick={() => setShowSearch(true)}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K Meta+K"
        >
          <IconSearch className="nav-icon" />
          <span>Search</span>
          <kbd className="side-kbd" aria-hidden="true" suppressHydrationWarning>
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>

        <nav className="nav" aria-label="Primary">
          <button
            type="button"
            className={`nav-link${tab === "overview" ? " is-active" : ""}`}
            onClick={() => goTab("overview")}
          >
            <IconDesk className="nav-icon" />
            <span className="nav-long">Front desk</span>
            <span className="nav-short">Desk</span>
          </button>
          <button
            type="button"
            className={`nav-link${tab === "members" ? " is-active" : ""}`}
            onClick={() => goTab("members")}
          >
            <IconMembers className="nav-icon" />
            <span>Members</span>
          </button>
          <button
            type="button"
            className={`nav-link${tab === "signups" ? " is-active" : ""}`}
            onClick={() => goTab("signups")}
            aria-label={signupOpen > 0 ? `Sign-ups, ${signupOpen} waiting` : undefined}
          >
            <IconSignups className="nav-icon" />
            <span>Sign-ups</span>
            {signupOpen > 0 && (
              <span className="nav-count tabular" aria-hidden="true">
                <span className="nav-dot" />
                {signupOpen}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`nav-link${tab === "attendance" ? " is-active" : ""}`}
            onClick={() => goTab("attendance")}
          >
            <IconAttendance className="nav-icon" />
            <span className="nav-long">Attendance</span>
            <span className="nav-short">Visits</span>
          </button>
          <button
            type="button"
            className={`nav-link${tab === "reminders" ? " is-active" : ""}`}
            onClick={() => goTab("reminders")}
          >
            <IconReminders className="nav-icon" />
            <span className="nav-long">Reminders</span>
            <span className="nav-short">Remind</span>
          </button>
          {user.role === "admin" && (
            <button
              type="button"
              className={`nav-link${tab === "staff" ? " is-active" : ""}`}
              onClick={() => goTab("staff")}
            >
              <IconStaff className="nav-icon" />
              <span className="nav-long">Staff &amp; Branches</span>
              <span className="nav-short">Staff</span>
            </button>
          )}
        </nav>
        <div className="visually-hidden" role="status" aria-live="polite">
          {signupAnnounce}
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="profile"
            onClick={() => setShowAccount(true)}
            aria-haspopup="dialog"
            aria-label={`${user.fullName}, account`}
          >
            <span className="profile-mark" aria-hidden="true">
              {user.fullName
                .replace(/\(.*?\)/g, "")
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase())
                .join("")}
            </span>
            <span className="profile-text">
              <span className="profile-name">{user.fullName}</span>
              <span className="profile-role">
                {user.role === "admin" ? "Admin · All branches" : `Front desk · ${user.branchName ?? "Branch"}`}
              </span>
            </span>
          </button>
          <SettingsMenu
            theme={theme}
            onAccount={() => setShowAccount(true)}
            onToggleTheme={toggleTheme}
            onSignOut={handleLogout}
          />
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
            className="icon-btn topbar-search"
            aria-label="Search"
            onClick={() => setShowSearch(true)}
          >
            <IconSearch />
          </button>

          <button
            type="button"
            className="btn btn-quiet new-member"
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
          <div className="page-head">
            <div className="page-heading">
              <h1 className="page-title">{pageTitle}</h1>
              <span className="page-date tabular">{formatShortDate(todayDateStr)}</span>
            </div>

            <div className="page-tools">
              {user.role === "admin" ? (
                <>
                  <div className="scope-seg" role="group" aria-label="Branch scope">
                    <button
                      type="button"
                      className="scope-opt"
                      aria-pressed={branchId === null}
                      onClick={() => refreshAll(null)}
                    >
                      All
                    </button>
                    {branches.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className="scope-opt"
                        aria-pressed={branchId === b.id}
                        onClick={() => refreshAll(b.id)}
                      >
                        {b.name.replace(/\s*\(.*\)\s*$/, "")}
                      </button>
                    ))}
                  </div>
                  <label className="visually-hidden" htmlFor="scope-select">
                    Branch scope
                  </label>
                  <select
                    id="scope-select"
                    className="scope-select"
                    value={branchId === null ? "all" : String(branchId)}
                    onChange={(e) => refreshAll(e.target.value === "all" ? null : Number(e.target.value))}
                  >
                    <option value="all">All branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <span className="scope-fixed">{user.branchName ?? "Assigned branch"}</span>
              )}
              {(tab === "overview" || tab === "members" || tab === "attendance") && (
                <a
                  className="text-btn"
                  href={`/api/export?type=${tab === "attendance" ? "attendance" : "members"}&branch=${branchParam}`}
                >
                  Export CSV
                </a>
              )}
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

          {tab === "overview" && (() => {
            const urgency = (m: MemberSnapshot) =>
              m.state === "expired" ? 0 : m.state === "expires_today" ? 1 : m.state === "expiring_3d" ? 2 : m.state === "expiring_7d" ? 3 : 4;
            const seen = new Set<number>();
            const attention = [...dashboard.queues.dueForRenewal, ...dashboard.queues.inactive30d]
              .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
              .sort((a, b) => urgency(a) - urgency(b) || a.daysRemaining - b.daysRemaining || b.daysSinceActivity - a.daysSinceActivity);
            const kinds = new Set(attention.map((m) => (urgency(m) === 0 ? "expired" : urgency(m) < 4 ? "expiring" : "inactive")));
            const seeAllFilter: MemberFilter = kinds.size === 1 ? ([...kinds][0] as MemberFilter) : "all";
            const mark = (m: MemberSnapshot): { tone: "act" | "watch" | "quiet"; text: string } => {
              if (m.state === "expired") {
                const d = Math.abs(m.daysRemaining);
                return { tone: "act", text: d === 0 ? "Expired today" : `Expired ${plural(d, "day")} ago` };
              }
              if (m.state === "expires_today") return { tone: "act", text: "Ends today" };
              if (m.state === "expiring_3d" || m.state === "expiring_7d")
                return { tone: "watch", text: `Ends in ${plural(m.daysRemaining, "day")}` };
              return { tone: "quiet", text: `Away ${plural(m.daysSinceActivity, "day")}` };
            };
            const nowHour = Number(
              new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Manila" }).format(new Date()),
            );
            const peakHour = dashboard.attendance.hourly.reduce((p, h) => (h.visits > p.visits ? h : p), dashboard.attendance.hourly[0]);
            const daily = dashboard.attendance.dailyTrend;
            const peakDay = daily.reduce((p, d) => (d.visits > p.visits ? d : p), daily[0]);
            const weekTotal = daily.reduce((s, d) => s + d.visits, 0);
            const dueSoon = dashboard.counts.expiringWindow + dashboard.counts.expiredUnrenewed;
            return (
            <>
              <section className="ov-strip" aria-label="Today at a glance">
                <div className="ov-stat">
                  <span className="ov-stat-label">Active members</span>
                  <span className="ov-stat-value">{dashboard.counts.activeValid}</span>
                  <span className="ov-stat-sub">
                    {dashboard.counts.activeMonthly} monthly · {dashboard.counts.activeAnnual} annual
                  </span>
                </div>
                <div className="ov-stat">
                  <span className="ov-stat-label">Visits today</span>
                  <span className="ov-stat-value">{dashboard.attendance.todayTotal}</span>
                  <span className="ov-stat-sub">{plural(weekTotal, "visit")} this week</span>
                </div>
                <div className="ov-stat">
                  <span className="ov-stat-label">
                    {dueSoon > 0 && (
                      <span
                        className={`ov-dot ${dashboard.counts.expiredUnrenewed > 0 || dashboard.counts.expiresToday > 0 ? "ov-dot-act" : "ov-dot-watch"}`}
                        aria-hidden="true"
                      />
                    )}
                    Renewals due
                  </span>
                  <span className="ov-stat-value">{dueSoon}</span>
                  <span className="ov-stat-sub">
                    {dashboard.counts.expiredUnrenewed} expired · {dashboard.counts.expiringWindow} ending this week
                  </span>
                </div>
                <div className="ov-stat">
                  <span className="ov-stat-label">Away 30+ days</span>
                  <span className="ov-stat-value">{dashboard.counts.inactive30d}</span>
                  <span className="ov-stat-sub">{dashboard.counts.newThisMonth} new this month</span>
                </div>
              </section>

              <section className="panel-card ov-attention" aria-labelledby="ov-attention-title">
                <div className="ov-group-head">
                  <h2 id="ov-attention-title" className="ov-title">Needs attention</h2>
                  {attention.length > 0 && <span className="ov-count">{attention.length}</span>}
                  {attention.length > 6 && (
                    <button
                      type="button"
                      className="ov-more"
                      onClick={() => {
                        setMemberFilter(seeAllFilter);
                        goTab("members");
                      }}
                    >
                      See all {attention.length}
                    </button>
                  )}
                </div>
                {attention.length === 0 ? (
                  <p className="ov-empty">Nobody needs you right now.</p>
                ) : (
                  <ul className="ov-list">
                    {attention.slice(0, 6).map((m) => {
                      const s = mark(m);
                      const needsRenewal = urgency(m) < 4;
                      return (
                        <li key={m.id} className="ov-row">
                          <div className="ov-who">
                            <button type="button" className="ov-name" onClick={() => openDrawer(m.id)}>
                              {m.fullName}
                            </button>
                            <span className="ov-code">
                              {m.memberCode}
                              {branchId === null && dashboard.branchBreakdown.length > 1 ? ` · ${m.branchName}` : ""}
                            </span>
                          </div>
                          <StatusMark tone={s.tone}>{s.text}</StatusMark>
                          {needsRenewal ? (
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
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => quickCheckinCode(m.memberCode)}
                            >
                              Check in
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {user.role === "admin" && branchId === null && dashboard.branchBreakdown.length > 1 && (
                <section className="ov-branches" aria-label="Branches">
                  {dashboard.branchBreakdown.map((b) => (
                    <div key={b.branchId} className="panel-card ov-branch">
                      <h2 className="ov-title">{b.branchName}</h2>
                      <p className="ov-stat-sub">
                        {plural(b.totalMembers, "member")} · {plural(b.todayCheckins, "visit")} today ·{" "}
                        {b.needAttention} need attention
                      </p>
                      <button type="button" className="ov-more ov-open" onClick={() => refreshAll(b.branchId)}>
                        Open branch
                      </button>
                    </div>
                  ))}
                </section>
              )}

              <section className="ov-charts">
                <figure className="panel-card chart chart-hourly">
                  <figcaption className="ov-chart-head">
                    <h2 className="ov-title">Traffic today</h2>
                    <span className="ov-stat-sub">{plural(dashboard.attendance.todayTotal, "check-in")}</span>
                  </figcaption>
                  <div className="chart-plot" style={{ "--cols": dashboard.attendance.hourly.length } as CSSProperties}>
                    {dashboard.attendance.hourly.map((h, i) => {
                      const pct = h.visits === 0 ? 0 : Math.max(6, Math.round((h.visits / maxHourly) * 100));
                      const isNow = h.hour === nowHour;
                      const isPeak = h === peakHour && h.visits > 0;
                      return (
                        <div
                          key={h.hour}
                          className={`chart-col${isNow ? " is-now" : ""}${isPeak ? " is-peak" : ""}${i % 3 !== 0 ? " is-minor" : ""}`}
                        >
                          <span className="chart-value">{isNow || isPeak ? h.visits : ""}</span>
                          <div className="chart-track">
                            <div className={`chart-bar${h.visits === 0 ? " is-zero" : ""}`} style={{ height: `${pct}%` }} />
                          </div>
                          <span className="chart-label">{h.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </figure>

                <figure className="panel-card chart chart-daily">
                  <figcaption className="ov-chart-head">
                    <h2 className="ov-title">Last 7 days</h2>
                    <span className="ov-stat-sub">{plural(weekTotal, "visit")}</span>
                  </figcaption>
                  <div className="chart-plot" style={{ "--cols": daily.length } as CSSProperties}>
                    {daily.map((d, i) => {
                      const pct = d.visits === 0 ? 0 : Math.max(6, Math.round((d.visits / maxDaily) * 100));
                      const isNow = i === daily.length - 1;
                      const isPeak = d === peakDay && d.visits > 0;
                      return (
                        <div key={d.date} className={`chart-col${isNow ? " is-now" : ""}${isPeak ? " is-peak" : ""}`}>
                          <span className="chart-value">{isNow || isPeak ? d.visits : ""}</span>
                          <div className="chart-track">
                            <div className={`chart-bar${d.visits === 0 ? " is-zero" : ""}`} style={{ height: `${pct}%` }} />
                          </div>
                          <span className="chart-label">{d.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </figure>
              </section>
            </>
            );
          })()}

          {tab === "members" && (
            <section className="panel-card members-panel">
              <div className="mt-toolbar">
                <div className="seg" role="group" aria-label="Show members">
                  {(
                    [
                      ["all", "All"],
                      ["attention", "Needs attention"],
                    ] as const
                  ).map(([key, label]) => {
                    const pressed =
                      key === "all" ? memberFilter === "all" : memberFilter === "attention";
                    const n = dashboard.counts.expiringWindow + dashboard.counts.expiredUnrenewed;
                    return (
                      <button
                        key={key}
                        type="button"
                        className="seg-btn"
                        aria-pressed={pressed}
                        onClick={() => setMemberFilter(key === "all" ? "all" : "attention")}
                      >
                        {label}
                        {key === "attention" && n > 0 && <span className="seg-count tabular">{n}</span>}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="search"
                  className="mt-search"
                  aria-label="Search members"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search name, code or phone"
                />
                <select
                  className="mt-more"
                  aria-label="More filters"
                  value={["active", "inactive", "returning", "expiring", "expired"].includes(memberFilter) ? memberFilter : ""}
                  onChange={(e) => setMemberFilter((e.target.value || "all") as MemberFilter)}
                >
                  <option value="">More</option>
                  <option value="expiring">Ending soon</option>
                  <option value="expired">Expired</option>
                  <option value="active">Active</option>
                  <option value="inactive">Away 30+ days</option>
                  <option value="returning">Returning</option>
                </select>
              </div>

              <div className="mt-wrap">
                <table className="mt-table">
                  <thead>
                    <tr>
                      <th scope="col">Member</th>
                      <th scope="col">Plan</th>
                      <th scope="col">Ends</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last visit</th>
                      <th scope="col">
                        <span className="mt-sr">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.length === 0 ? (
                      <tr className="mt-empty">
                        <td colSpan={6}>No members match.</td>
                      </tr>
                    ) : (
                      filteredMembers.map((m) => {
                        const renewFirst = needsRenewal(m);
                        const startRenew = () => {
                          setRenewTarget(m);
                          setRenewPlan(m.planType);
                        };
                        return (
                          <tr key={m.id}>
                            <td className="m-name" data-label="Member">
                              <button type="button" className="m-name-btn" onClick={() => openDrawer(m.id)}>
                                {m.fullName}
                              </button>
                              <span className="m-sub tabular">
                                {m.memberCode}
                                {m.phone ? ` · ${m.phone}` : ""}
                              </span>
                            </td>
                            <td className="m-plan" data-label="Plan">
                              {domainPlanLabel(m.planType)}
                              {m.planType === "consumable" && m.sessionsRemaining !== null ? ` (${m.sessionsRemaining} left)` : ""}
                              {m.memberTier === "non_member" ? " · Non-Member" : ""}
                              {branchId === null ? ` · ${m.branchName.replace(/\s*\(.*\)$/, "")}` : ""}
                            </td>
                            <td className="m-ends tabular" data-label="Ends">
                              <span className="m-cell-label">Ends </span>
                              {shortDay(m.expiresOn, todayDateStr)}
                            </td>
                            <td className="m-status" data-label="Status">
                              <MemberMark member={m} />
                            </td>
                            <td className="m-visit tabular" data-label="Last visit">
                              <span className="m-cell-label">Last visit </span>
                              {lastVisitLabel(m, todayDateStr)}
                            </td>
                            <td className="m-actions">
                              <div className="m-actions-inner">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={busy}
                                  onClick={renewFirst ? startRenew : () => quickCheckinCode(m.memberCode)}
                                >
                                  {renewFirst ? "Renew" : "Check in"}
                                </button>
                                <OverflowMenu
                                  label={`More for ${m.fullName}`}
                                  items={[
                                    renewFirst
                                      ? { label: "Check in", onSelect: () => quickCheckinCode(m.memberCode), disabled: busy }
                                      : { label: "Renew", onSelect: startRenew },
                                    { label: "Edit", onSelect: () => openEditModal(m) },
                                    { label: "History", onSelect: () => openDrawer(m.id) },
                                    ...(user.role === "admin"
                                      ? [
                                          {
                                            label: "Delete",
                                            danger: true,
                                            onSelect: () => handleDeleteMember(m),
                                            confirm: { question: `Delete ${m.fullName} and their history?`, action: "Delete" },
                                          },
                                        ]
                                      : []),
                                  ]}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })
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
              <div className="attlog-head">
                <div>
                  <h2 className="attlog-title">Today&apos;s visits</h2>
                  <p className="row-sub tabular">
                    {dashboard.todayCheckins.length === 0
                      ? "No check-ins yet today"
                      : `${plural(dashboard.todayCheckins.length, "check-in")} today`}
                  </p>
                </div>
              </div>
              {dashboard.todayCheckins.length === 0 ? (
                <p className="row-sub attlog-empty">Check members in from the top bar and they show up here.</p>
              ) : (
                (() => {
                  const snapById = new Map(dashboard.snapshots.map((s) => [s.id, s]));
                  const showBranch = branchId === null && branches.length > 1;
                  return (
                    <ul className="attlog-list" aria-label="Today's check-ins, newest first">
                      {dashboard.todayCheckins.map((log) => (
                        <li key={log.id} className="attlog-row">
                          <span className="attlog-time tabular">
                            {log.checkedInAt.slice(11, 16)}
                            {log.checkedOutAt ? ` – ${log.checkedOutAt.slice(11, 16)}` : ""}
                          </span>
                          <span className="attlog-who">
                            <button
                              type="button"
                              className="attlog-name"
                              onClick={() => openDrawer(log.memberId)}
                              aria-label={`${log.fullName}, open visit history`}
                            >
                              {log.fullName}
                            </button>
                            <span className="row-sub tabular">
                              {log.memberCode}
                              {" · "}
                              {memberTierLabel(log.memberTier)} · {domainPlanLabel(log.planType)}
                              {showBranch ? ` · ${log.branchName}` : ""}
                            </span>
                          </span>
                          <span className="attlog-mark" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                            {doorMark(snapById.get(log.memberId))}
                            {!log.checkedOutAt && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => handleCheckout(log.id)}
                              >
                                Time out
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  );
                })()
              )}
            </section>
          )}

          {tab === "reminders" && (
            <>
              <section className="panel-card">
                <div className="rem-head">
                  <div>
                    <h2 className="rem-title">Email reminders</h2>
                    <p className="row-sub">
                      Sent once a day, each at most once per member.
                      {emailLive ? "" : " Email isn't connected yet, so reminders are saved as previews."}
                    </p>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={handleRunReminders}>
                    Run today&apos;s reminders
                  </button>
                </div>
                <ul className="rem-list" aria-label="Reminder messages">
                  {templates.map((tpl, idx) => (
                    <li key={tpl.triggerType} className="rem-item">
                      <div className="rem-item-head">
                        <span className="rem-item-text">
                          <span className="rem-item-name">{tpl.label}</span>
                          <span className="row-sub">{tpl.isEnabled ? tpl.subject : "Off"}</span>
                        </span>
                        <label className="rem-switch">
                          <input
                            type="checkbox"
                            role="switch"
                            checked={tpl.isEnabled}
                            disabled={user.role !== "admin" || busy}
                            aria-label={`${tpl.label} reminder`}
                            onChange={(e) => {
                              const updated = { ...tpl, isEnabled: e.target.checked };
                              const next = [...templates];
                              next[idx] = updated;
                              setTemplates(next);
                              void handleSaveTemplate(updated);
                            }}
                          />
                          <span className="rem-switch-track" aria-hidden="true" />
                        </label>
                      </div>
                      <details className="rem-edit">
                        <summary>{user.role === "admin" ? "Edit message" : "View message"}</summary>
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
                          <div className="rem-item-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => handleSaveTemplate(tpl)}
                            >
                              Save message
                            </button>
                          </div>
                        )}
                      </details>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="panel-card">
                <h2 className="rem-title" style={{ marginBottom: 12 }}>Sent reminders</h2>
                {dispatches.length === 0 ? (
                  <p className="row-sub">Nothing sent yet. Run today&apos;s reminders to send the first batch.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="simple-table rem-log">
                      <thead>
                        <tr>
                          <th>When</th>
                          <th>Member</th>
                          <th>Reminder</th>
                          <th>
                            <span className="visually-hidden">Delivery</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {dispatches.map((d) => (
                          <tr key={d.id}>
                            <td className="row-sub tabular">{shortStamp(d.dispatchedAt)}</td>
                            <td>
                              <span className="rem-log-name">{d.fullName}</span>
                              <span className="row-sub rem-log-sub">
                                {d.recipient}
                                {branchId === null && branches.length > 1 ? ` · ${d.branchName}` : ""}
                              </span>
                            </td>
                            <td>{reminderLabel(d.triggerType)}</td>
                            <td>{deliveryMark(d.deliveryStatus, emailLive)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {tab === "staff" && user.role === "admin" && (
            <>
              <section className="panel-card">
                <div className="branch-bar">
                  <div>
                    <h2 className="staff-title">Backups</h2>
                    <p className="row-sub">
                      A full copy of branches, staff, members, renewals and visits. Download one before big changes.
                    </p>
                  </div>
                  <div className="row-btns">
                    <a className="btn btn-secondary btn-sm" href="/api/backup">
                      Download backup
                    </a>
                    <a className="btn btn-ghost btn-sm" href="/api/export?type=members&branch=all">
                      Members CSV
                    </a>
                  </div>
                </div>
              </section>

              <section className="panel-card">
                <KioskSection api={api} user={user} branches={branches} onNotice={setNotice} />
              </section>

              <section className="branch-grid">
                <div className="panel-card">
                  <h2 className="staff-title" style={{ marginBottom: 12 }}>Branches</h2>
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
                            className="btn btn-ghost btn-sm"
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
                  <h2 className="staff-title" style={{ marginBottom: 12 }}>Add a staff login</h2>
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
                        <option value="staff">Front desk (one branch)</option>
                        <option value="admin">Admin (all branches)</option>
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
                <h2 className="staff-title" style={{ marginBottom: 12 }}>Staff</h2>
                <ul className="staff-list" aria-label="Staff accounts">
                  {staff.map((acc) => (
                    <li key={acc.id} className={`staff-row${acc.isActive ? "" : " is-disabled"}`}>
                      <span className="staff-row-text">
                        <span className="staff-row-name">
                          {acc.fullName}
                          {acc.id === user.id ? <span className="row-sub"> (you)</span> : null}
                        </span>
                        <span className="row-sub staff-row-email">{acc.email}</span>
                      </span>
                      <span className="row-sub staff-row-role">
                        {acc.role === "admin" ? "Admin · All branches" : `Front desk · ${acc.branchName ?? "No branch"}`}
                      </span>
                      <span className="staff-row-status">
                        {acc.isActive ? null : <StatusMark tone="quiet">Disabled</StatusMark>}
                      </span>
                      <span className="staff-row-actions">
                        {acc.id !== user.id ? (
                          <OverflowMenu
                            label={`More for ${acc.fullName}`}
                            items={[
                              { label: "Reset password", onSelect: () => setResetTarget(acc) },
                              acc.isActive
                                ? {
                                    label: "Disable",
                                    onSelect: () => handleToggleStaff(acc),
                                    disabled: busy,
                                    confirm: { question: `Disable ${acc.fullName}? They can't sign in until enabled.`, action: "Disable" },
                                  }
                                : { label: "Enable", onSelect: () => handleToggleStaff(acc), disabled: busy },
                            ]}
                          />
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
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
                <label htmlFor={`${fid}-membership-plan-0`}>Package</label>
                <select id={`${fid}-membership-plan-0`}
                  value={regForm.planType}
                  onChange={(e) =>
                    setRegForm({ ...regForm, planType: parsePlanType(e.target.value) })
                  }
                >
                  {PLAN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-member-tier-0`}>Member status</label>
                <select id={`${fid}-member-tier-0`}
                  value={regForm.memberTier}
                  onChange={(e) => setRegForm({ ...regForm, memberTier: parseMemberTier(e.target.value) })}
                >
                  <option value="member">Member (M)</option>
                  <option value="non_member">Non-Member (NM)</option>
                </select>
              </div>
              {regForm.planType === "consumable" && (
                <div className="form-field">
                  <label htmlFor={`${fid}-sessions-0`}>Consumable sessions</label>
                  <input id={`${fid}-sessions-0`}
                    type="number"
                    min={1}
                    max={365}
                    value={regForm.consumableSessions}
                    onChange={(e) => setRegForm({ ...regForm, consumableSessions: Number(e.target.value) || 10 })}
                  />
                </div>
              )}
              <div className="form-field">
                <label htmlFor={`${fid}-mobile-number-0`}>Contact no.</label>
                <input id={`${fid}-mobile-number-0`}
                  type="tel"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  placeholder="09171234567"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-email-address-for-remind-0`}>Email address</label>
                <input id={`${fid}-email-address-for-remind-0`}
                  type="email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="member@example.ph"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-dob-0`}>Date of birth</label>
                <input id={`${fid}-dob-0`}
                  type="date"
                  value={regForm.dateOfBirth}
                  onChange={(e) => setRegForm({ ...regForm, dateOfBirth: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-start-date-0`}>Membership date</label>
                <input id={`${fid}-start-date-0`}
                  type="date"
                  required
                  value={regForm.startsOn}
                  onChange={(e) => setRegForm({ ...regForm, startsOn: e.target.value })}
                />
              </div>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-address-0`}>Address</label>
                <input id={`${fid}-address-0`}
                  type="text"
                  value={regForm.address}
                  onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                  placeholder="Street, Barangay, City"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-medical-0`}>Medical conditions</label>
                <input id={`${fid}-medical-0`}
                  type="text"
                  value={regForm.medicalConditions}
                  onChange={(e) => setRegForm({ ...regForm, medicalConditions: e.target.value })}
                  placeholder="None or specify"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-allergies-0`}>Allergies</label>
                <input id={`${fid}-allergies-0`}
                  type="text"
                  value={regForm.allergies}
                  onChange={(e) => setRegForm({ ...regForm, allergies: e.target.value })}
                  placeholder="None or specify"
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-em-name-0`}>Emergency contact name</label>
                <input id={`${fid}-em-name-0`}
                  type="text"
                  value={regForm.emergencyContactName}
                  onChange={(e) => setRegForm({ ...regForm, emergencyContactName: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-em-phone-0`}>Emergency contact no.</label>
                <input id={`${fid}-em-phone-0`}
                  type="tel"
                  value={regForm.emergencyContactPhone}
                  onChange={(e) => setRegForm({ ...regForm, emergencyContactPhone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-annual-enrolled-0`}>Annual card enrolled (optional)</label>
                <input id={`${fid}-annual-enrolled-0`}
                  type="date"
                  value={regForm.annualEnrolledOn}
                  onChange={(e) => setRegForm({ ...regForm, annualEnrolledOn: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-annual-valid-0`}>Annual card validity (optional)</label>
                <input id={`${fid}-annual-valid-0`}
                  type="date"
                  value={regForm.annualExpiresOn}
                  onChange={(e) => setRegForm({ ...regForm, annualExpiresOn: e.target.value })}
                />
              </div>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-notes-0`}>Notes</label>
                <input id={`${fid}-notes-0`}
                  type="text"
                  value={regForm.notes}
                  onChange={(e) => setRegForm({ ...regForm, notes: e.target.value })}
                  placeholder="Locker number or remarks"
                />
              </div>
              <div className="form-field is-full">
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={regForm.waiverAccepted}
                    onChange={(e) => setRegForm({ ...regForm, waiverAccepted: e.target.checked })}
                  />
                  <span>Member signed the TOHLDA Waiver &amp; Release Form</span>
                </label>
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
              <div className="form-field">
                <label htmlFor={`${fid}-edit-dob`}>Date of birth</label>
                <input id={`${fid}-edit-dob`}
                  type="date"
                  value={editForm.dateOfBirth}
                  onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-tier`}>Member status</label>
                <select id={`${fid}-edit-tier`}
                  value={editForm.memberTier}
                  onChange={(e) => setEditForm({ ...editForm, memberTier: parseMemberTier(e.target.value) })}
                >
                  <option value="member">Member (M)</option>
                  <option value="non_member">Non-Member (NM)</option>
                </select>
              </div>
              <div className="form-field is-full">
                <label htmlFor={`${fid}-edit-address`}>Address</label>
                <input id={`${fid}-edit-address`}
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-med`}>Medical conditions</label>
                <input id={`${fid}-edit-med`}
                  type="text"
                  value={editForm.medicalConditions}
                  onChange={(e) => setEditForm({ ...editForm, medicalConditions: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-allergy`}>Allergies</label>
                <input id={`${fid}-edit-allergy`}
                  type="text"
                  value={editForm.allergies}
                  onChange={(e) => setEditForm({ ...editForm, allergies: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-em-name`}>Emergency contact name</label>
                <input id={`${fid}-edit-em-name`}
                  type="text"
                  value={editForm.emergencyContactName}
                  onChange={(e) => setEditForm({ ...editForm, emergencyContactName: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-em-phone`}>Emergency contact no.</label>
                <input id={`${fid}-edit-em-phone`}
                  type="tel"
                  value={editForm.emergencyContactPhone}
                  onChange={(e) => setEditForm({ ...editForm, emergencyContactPhone: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-ann-enr`}>Annual card enrolled</label>
                <input id={`${fid}-edit-ann-enr`}
                  type="date"
                  value={editForm.annualEnrolledOn}
                  onChange={(e) => setEditForm({ ...editForm, annualEnrolledOn: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${fid}-edit-ann-exp`}>Annual card validity</label>
                <input id={`${fid}-edit-ann-exp`}
                  type="date"
                  value={editForm.annualExpiresOn}
                  onChange={(e) => setEditForm({ ...editForm, annualExpiresOn: e.target.value })}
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

      {drawerDetail && (() => {
        const d = drawerDetail.snapshot;
        const mark = memberMark(d);
        const renewFirst = needsRenewal(d);
        const startRenew = () => {
          setRenewTarget(d);
          setRenewPlan(d.planType);
        };
        return (
        <Dialog
          title={d.fullName}
          subtitle={d.memberCode}
          onClose={() => setDrawerDetail(null)}
          layerClassName="drawer-layer"
          className="member-drawer"
          backdropStyle={{ placeItems: "stretch", justifyItems: "end", padding: 0 }}
          boxStyle={{ width: "min(480px, 100vw)", maxHeight: "100dvh", height: "100dvh", borderRadius: 0 }}
        >
            <p className="drawer-state">
              {mark ? <StatusMark tone={mark.tone}>{mark.text}</StatusMark> : <span>{memberStateSentence(d)}</span>}
            </p>

            <dl className="drawer-facts">
              <div><dt>Package</dt><dd>{domainPlanLabel(d.planType)}{d.planType === "consumable" && d.sessionsRemaining !== null ? ` (${d.sessionsRemaining}/${d.sessionsTotal ?? d.sessionsRemaining} sessions left)` : ""}</dd></div>
              <div><dt>Tier</dt><dd>{memberTierLabel(d.memberTier)}</dd></div>
              <div><dt>Ends</dt><dd className="tabular">{shortDay(d.expiresOn, todayDateStr)}</dd></div>
              <div><dt>Last visit</dt><dd className="tabular">{lastVisitLabel(d, todayDateStr)}</dd></div>
              <div><dt>Visits</dt><dd className="tabular">{d.totalCheckins}</dd></div>
              <div><dt>Phone</dt><dd className="tabular">{d.phone || "None"}</dd></div>
              <div><dt>Email</dt><dd className="drawer-email">{d.email || "None"}</dd></div>
              {d.dateOfBirth && (
                <div><dt>Date of birth</dt><dd className="tabular">{formatShortDate(d.dateOfBirth)}{d.age !== null ? ` (${d.age} yrs)` : ""}</dd></div>
              )}
              {d.address && <div><dt>Address</dt><dd>{d.address}</dd></div>}
              {(d.emergencyContactName || d.emergencyContactPhone) && (
                <div><dt>Emergency</dt><dd className="tabular">{[d.emergencyContactName, d.emergencyContactPhone].filter(Boolean).join(" · ")}</dd></div>
              )}
              {d.medicalConditions && <div><dt>Medical</dt><dd>{d.medicalConditions}</dd></div>}
              {d.allergies && <div><dt>Allergies</dt><dd>{d.allergies}</dd></div>}
              {(d.annualEnrolledOn || d.annualExpiresOn) && (
                <div><dt>Annual card</dt><dd className="tabular">{[d.annualEnrolledOn ? formatShortDate(d.annualEnrolledOn) : "", d.annualExpiresOn ? `valid ${formatShortDate(d.annualExpiresOn)}` : ""].filter(Boolean).join(" · ")}</dd></div>
              )}
              {d.waiverAcceptedAt && <div><dt>Waiver</dt><dd className="tabular">Signed {shortDay(d.waiverAcceptedAt, todayDateStr)}</dd></div>}
              <div><dt>Branch</dt><dd>{d.branchName}</dd></div>
              <div><dt>Joined</dt><dd className="tabular">{shortDay(d.joinedOn, todayDateStr)}</dd></div>
              <div className="pin-row">
                <dt>Check-in PIN</dt>
                <dd>
                  {pinConfirm ? (
                    <span className="pin-confirm">
                      <span className="row-sub">This replaces the old PIN.</span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={pinBusy}
                        onClick={() => handleIssuePin(d)}
                        data-autofocus
                      >
                        {pinBusy ? "Issuing" : "Issue PIN"}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPinConfirm(false)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <span className="row-sub">Used at the kiosk with the member code</span>
                  )}
                </dd>
              </div>
            </dl>

            <section className="drawer-section">
              <h3>Membership cycles</h3>
              <ul className="quiet-list">
                {drawerDetail.cycles.map((c) => (
                  <li key={c.id}>
                    <span>
                      {c.is_renewal ? "Renewal" : "Registration"}, {domainPlanLabel(parsePlanType(c.plan_type))}
                    </span>
                    <span className="tabular muted">
                      {shortDay(c.starts_on, todayDateStr)} to {shortDay(c.expires_on, todayDateStr)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="drawer-section">
              <h3>Recent visits</h3>
              {drawerDetail.attendance.length === 0 ? (
                <p className="row-sub">No visits yet.</p>
              ) : (
                <ul className="quiet-list">
                  {drawerDetail.attendance.slice(0, 8).map((a) => (
                    <li key={a.id}>
                      <span className="tabular">
                        {shortDay(a.checked_in_at, todayDateStr)} {a.checked_in_at.slice(11, 16)}
                        {a.checked_out_at ? ` – ${a.checked_out_at.slice(11, 16)}` : ""}
                      </span>
                      {branchId === null && <span className="muted">{a.branch_name}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {drawerDetail.notifications.length > 0 && (
              <section className="drawer-section">
                <h3>Reminders sent</h3>
                <ul className="quiet-list">
                  {drawerDetail.notifications.slice(0, 6).map((n) => (
                    <li key={n.id}>
                      <span>
                        {n.trigger_type === "inactive_30d"
                          ? "Win-back"
                          : n.trigger_type === "expiry_0d"
                          ? "Ends today"
                          : n.trigger_type === "expiry_3d"
                          ? "Ends in 3 days"
                          : n.trigger_type === "expiry_7d"
                          ? "Ends in 7 days"
                          : n.trigger_type}
                        {n.delivery_status === "failed" ? ", failed" : ""}
                      </span>
                      <span className="tabular muted">{shortDay(n.dispatched_at, todayDateStr)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="drawer-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={renewFirst ? startRenew : () => quickCheckinCode(d.memberCode)}
              >
                {renewFirst ? "Renew" : "Check in"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => openEditModal(d)}>
                Edit
              </button>
              <OverflowMenu
                label={`More for ${d.fullName}`}
                items={[
                  renewFirst
                    ? { label: "Check in", onSelect: () => quickCheckinCode(d.memberCode), disabled: busy }
                    : { label: "Renew", onSelect: startRenew },
                  { label: "Issue new PIN", onSelect: () => setPinConfirm(true) },
                  ...(user.role === "admin"
                    ? [
                        {
                          label: "Delete",
                          danger: true,
                          onSelect: () => handleDeleteMember(d),
                          confirm: { question: `Delete ${d.fullName} and their history?`, action: "Delete" },
                        },
                      ]
                    : []),
                ]}
              />
            </div>
        </Dialog>
        );
      })()}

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
                  onChange={(e) => setRenewPlan(parsePlanType(e.target.value))}
                >
                  {PLAN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              {renewPlan === "consumable" && (
                <div className="form-field is-full">
                  <label htmlFor={`${fid}-renew-sessions-0`}>Consumable sessions</label>
                  <input id={`${fid}-renew-sessions-0`}
                    type="number"
                    min={1}
                    max={365}
                    value={renewSessions}
                    onChange={(e) => setRenewSessions(Number(e.target.value) || 10)}
                  />
                </div>
              )}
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
          <span className="row-sub">{user.branchName ?? "Your branch"}</span>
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
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmSignOut(true)}>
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

function planLabel(plan: PlanType): string {
  return domainPlanLabel(plan);
}

/** The one thing staff at the door should know about a visitor, or nothing when the membership is fine. */
function doorMark(snap: MemberSnapshot | undefined): ReactNode {
  if (!snap) return null;
  const days = snap.daysRemaining;
  if (snap.state === "expired") {
    const ago = Math.abs(days);
    return <StatusMark tone="act">{ago <= 1 ? "Expired yesterday" : `Expired ${ago} days ago`}</StatusMark>;
  }
  if (snap.state === "expires_today") return <StatusMark tone="act">Ends today</StatusMark>;
  if (snap.state === "expiring_3d" || snap.state === "expiring_7d") {
    return <StatusMark tone="watch">{days === 1 ? "Ends tomorrow" : `Ends in ${days} days`}</StatusMark>;
  }
  return null;
}

/** "Dec 17, 09:05" from a Manila "YYYY-MM-DD HH:MM:SS" stamp; the year only when it is not this year. */
function shortStamp(stamp: string): string {
  const [y, m, d] = stamp.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return stamp;
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
  const year = y === new Date().getFullYear() ? "" : ` ${y}`;
  const time = stamp.slice(11, 16);
  return `${month} ${d}${year}${time ? `, ${time}` : ""}`;
}

const REMINDER_LABELS: Record<TriggerType, string> = {
  expiry_7d: "Ends in 7 days",
  expiry_3d: "Ends in 3 days",
  expiry_0d: "Ends today",
  inactive_30d: "Away 30 days",
};

function reminderLabel(trigger: TriggerType): string {
  return REMINDER_LABELS[trigger] ?? trigger;
}

/** Normal live delivery shows nothing; only the exceptions get words. */
function deliveryMark(status: string, emailLive: boolean): ReactNode {
  if (status === "sent_live") return null;
  if (status === "failed") return <StatusMark tone="act">Failed</StatusMark>;
  // While email is off every row is a preview; the header already says so.
  if (status === "preview_outbox") return emailLive ? <StatusMark tone="quiet">Preview only</StatusMark> : null;
  return <StatusMark tone="quiet">{status.replace(/_/g, " ")}</StatusMark>;
}

/** "Waiting 2 days" once a sign-up has sat for more than a day, else null. */
function waitingMark(createdAt: string, now: number): ReactNode {
  const then = Date.parse(`${createdAt.replace(" ", "T")}+08:00`);
  if (Number.isNaN(then)) return null;
  const hours = (now - then) / 3_600_000;
  if (hours <= 24) return null;
  const days = Math.max(1, Math.floor(hours / 24));
  return <StatusMark tone="watch">{days === 1 ? "Waiting 1 day" : `Waiting ${days} days`}</StatusMark>;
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
                  <span className="signup-row-meta row-sub">
                    <span>
                      {planLabel(r.planInterest)}
                      {showBranch ? ` · ${r.branchName}` : ""}
                      {r.status === "reviewing"
                        ? ` · In review${r.handledByName ? ` by ${r.handledByName}` : ""}`
                        : ""}
                    </span>
                    {waitingMark(r.createdAt, now)}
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
                  ) : null}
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
            <dd>{domainPlanLabel(ticket.planInterest)}</dd>
          </div>
          {ticket.dateOfBirth && (
            <div><dt>Date of birth</dt><dd className="tabular">{formatShortDate(ticket.dateOfBirth)}</dd></div>
          )}
          {ticket.address && (
            <div><dt>Address</dt><dd>{ticket.address}</dd></div>
          )}
          {(ticket.emergencyContactName || ticket.emergencyContactPhone) && (
            <div><dt>Emergency</dt><dd className="tabular">{[ticket.emergencyContactName, ticket.emergencyContactPhone].filter(Boolean).join(" · ")}</dd></div>
          )}
          {ticket.medicalConditions && (
            <div><dt>Medical</dt><dd>{ticket.medicalConditions}</dd></div>
          )}
          {ticket.allergies && (
            <div><dt>Allergies</dt><dd>{ticket.allergies}</dd></div>
          )}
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
                onChange={(e) => setPlan(parsePlanType(e.target.value))}
                data-autofocus
              >
                {PLAN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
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
