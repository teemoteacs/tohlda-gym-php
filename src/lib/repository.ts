import { hashPassword, verifyPassword } from "./auth.ts";
import type { DbAdapter } from "./db.ts";
import {
  type Branch,
  type DispatchLog,
  type MemberRow,
  type MemberSnapshot,
  type MessageTemplate,
  type PlanType,
  type SessionUser,
  type StaffAccount,
  type TriggerType,
  type UserRole,
  addDays,
  computeExpiry,
  isCurrentlyValid,
  manilaTodayParts,
  renderTemplateString,
  toCsv,
  toMemberSnapshot,
} from "./domain.ts";

export interface BranchSummary {
  branchId: number;
  branchName: string;
  totalMembers: number;
  activeValid: number;
  expiringSoon: number;
  expired: number;
  inactive30d: number;
  todayCheckins: number;
}

export interface DashboardPayload {
  counts: {
    total: number;
    activeValid: number;
    activeMonthly: number;
    activeAnnual: number;
    expiring7d: number;
    expiring3d: number;
    expiresToday: number;
    expiringWindow: number;
    expiredUnrenewed: number;
    inactive30d: number;
    newThisMonth: number;
    returningMembers: number;
    firstTimeMembers: number;
  };
  attendance: {
    todayTotal: number;
    hourly: Array<{ hour: number; label: string; visits: number }>;
    dailyTrend: Array<{ date: string; label: string; visits: number }>;
  };
  branchBreakdown: BranchSummary[];
  queues: {
    dueForRenewal: MemberSnapshot[];
    expiredUnrenewed: MemberSnapshot[];
    inactive30d: MemberSnapshot[];
  };
  snapshots: MemberSnapshot[];
  todayCheckins: Array<{
    id: number;
    memberId: number;
    memberCode: string;
    fullName: string;
    branchId: number;
    branchName: string;
    checkedInAt: string;
  }>;
}

export class GymRepository {
  private readonly db: DbAdapter;

  constructor(db: DbAdapter) {
    this.db = db;
  }

  async authenticate(email: string, password: string): Promise<SessionUser | null> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) return null;

    const rows = await this.db.query<{
      id: number;
      email: string;
      password_hash: string;
      full_name: string;
      role: string;
      branch_id: number | null;
      branch_name: string | null;
      is_active: number;
    }>(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.branch_id, b.name AS branch_name, u.is_active
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE LOWER(u.email) = $1
       LIMIT 1`,
      [normalized]
    );

    const user = rows[0];
    if (!user || Number(user.is_active) !== 1) return null;
    if (!verifyPassword(password, user.password_hash)) return null;

    return {
      id: Number(user.id),
      email: user.email,
      fullName: user.full_name,
      role: user.role === "admin" ? "admin" : "staff",
      branchId: user.branch_id === null ? null : Number(user.branch_id),
      branchName: user.branch_name ?? null,
    };
  }

  async listBranches(): Promise<Branch[]> {
    const rows = await this.db.query<{ id: number; slug: string; name: string; address: string }>(
      "SELECT id, slug, name, address FROM branches ORDER BY id ASC"
    );
    return rows.map((r) => ({
      id: Number(r.id),
      slug: r.slug,
      name: r.name,
      address: r.address,
    }));
  }

  async updateBranch(id: number, name: string, address: string): Promise<void> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Branch name is required.");
    await this.db.execute(
      "UPDATE branches SET name = $1, address = $2 WHERE id = $3",
      [cleanName.slice(0, 120), address.trim().slice(0, 240), id]
    );
  }

  async listStaff(): Promise<StaffAccount[]> {
    const rows = await this.db.query<{
      id: number;
      email: string;
      full_name: string;
      role: string;
      branch_id: number | null;
      branch_name: string | null;
      is_active: number;
      created_at: string;
    }>(
      `SELECT u.id, u.email, u.full_name, u.role, u.branch_id, b.name AS branch_name, u.is_active, u.created_at
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.id ASC`
    );
    return rows.map((r) => ({
      id: Number(r.id),
      email: r.email,
      fullName: r.full_name,
      role: r.role === "admin" ? "admin" : "staff",
      branchId: r.branch_id === null ? null : Number(r.branch_id),
      branchName: r.branch_name ?? null,
      isActive: Number(r.is_active) === 1,
      createdAt: r.created_at,
    }));
  }

  async createStaff(input: {
    email: string;
    password: string;
    fullName: string;
    role: UserRole;
    branchId: number | null;
  }): Promise<number> {
    const email = input.email.trim().toLowerCase();
    const fullName = input.fullName.trim();
    if (!email || !email.includes("@")) throw new Error("Enter a valid staff email address.");
    if (input.password.length < 6) throw new Error("Password must be at least 6 characters.");
    if (!fullName) throw new Error("Enter the staff member's full name.");
    if (input.role === "staff" && !input.branchId) {
      throw new Error("Front-desk staff accounts must be assigned to a branch.");
    }

    const existing = await this.db.query<{ id: number }>(
      "SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [email]
    );
    if (existing.length > 0) {
      throw new Error("An account with that email already exists.");
    }

    const { dateTimeStr } = manilaTodayParts();
    const [inserted] = await this.db.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, full_name, role, branch_id, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, 1, $6) RETURNING id`,
      [
        email,
        hashPassword(input.password),
        fullName.slice(0, 160),
        input.role,
        input.role === "admin" ? null : input.branchId,
        dateTimeStr,
      ]
    );
    return Number(inserted.id);
  }

  async toggleStaffActive(userId: number, active: boolean, actorId: number): Promise<void> {
    if (userId === actorId && !active) {
      throw new Error("You cannot disable your own active admin session.");
    }
    await this.db.execute("UPDATE users SET is_active = $1 WHERE id = $2", [active ? 1 : 0, userId]);
  }

  async listMemberSnapshots(branchId: number | null, now: Date = new Date()): Promise<MemberSnapshot[]> {
    const { dateStr } = manilaTodayParts(now);
    const params: Array<number> = [];
    const whereClause = branchId !== null ? "WHERE m.branch_id = $1" : "";
    if (branchId !== null) params.push(branchId);

    const rows = await this.db.query<MemberRow>(
      `SELECT
          m.id,
          m.branch_id,
          b.name AS branch_name,
          m.member_code,
          m.full_name,
          m.phone,
          m.email,
          m.joined_on,
          m.notes,
          latest.plan_type,
          latest.starts_on,
          latest.expires_on,
          COALESCE(cycles.cycle_count, 1) AS cycle_count,
          COALESCE(cycles.renewal_count, 0) AS renewal_count,
          att.last_checkin_at,
          COALESCE(att.total_checkins, 0) AS total_checkins
       FROM members m
       INNER JOIN branches b ON b.id = m.branch_id
       LEFT JOIN membership_cycles latest ON latest.id = (
         SELECT mc.id FROM membership_cycles mc
         WHERE mc.member_id = m.id
         ORDER BY mc.expires_on DESC, mc.id DESC
         LIMIT 1
       )
       LEFT JOIN (
         SELECT
           member_id,
           COUNT(*) AS cycle_count,
           SUM(CASE WHEN is_renewal = 1 THEN 1 ELSE 0 END) AS renewal_count
         FROM membership_cycles
         GROUP BY member_id
       ) cycles ON cycles.member_id = m.id
       LEFT JOIN (
         SELECT
           member_id,
           MAX(checked_in_at) AS last_checkin_at,
           COUNT(*) AS total_checkins
         FROM attendance_logs
         GROUP BY member_id
       ) att ON att.member_id = m.id
       ${whereClause}
       ORDER BY m.id DESC`,
      params
    );

    return rows.map((row) => toMemberSnapshot(row, dateStr));
  }

  async findMemberSnapshot(
    memberId: number,
    allowedBranchId: number | null,
    now: Date = new Date()
  ): Promise<MemberSnapshot | null> {
    const list = await this.listMemberSnapshots(allowedBranchId, now);
    return list.find((m) => m.id === memberId) ?? null;
  }

  async getMemberDetail(memberId: number, allowedBranchId: number | null, now: Date = new Date()) {
    const snapshot = await this.findMemberSnapshot(memberId, allowedBranchId, now);
    if (!snapshot) return null;

    const cycles = await this.db.query<{
      id: number;
      plan_type: string;
      starts_on: string;
      expires_on: string;
      is_renewal: number;
      recorded_at: string;
    }>(
      `SELECT id, plan_type, starts_on, expires_on, is_renewal, recorded_at
       FROM membership_cycles WHERE member_id = $1 ORDER BY id DESC`,
      [memberId]
    );

    const attendance = await this.db.query<{
      id: number;
      checked_in_at: string;
      branch_name: string;
    }>(
      `SELECT a.id, a.checked_in_at, b.name AS branch_name
       FROM attendance_logs a
       INNER JOIN branches b ON b.id = a.branch_id
       WHERE a.member_id = $1
       ORDER BY a.checked_in_at DESC
       LIMIT 20`,
      [memberId]
    );

    const notifications = await this.db.query<{
      id: number;
      trigger_type: string;
      recipient: string;
      rendered_message: string;
      delivery_status: string;
      dispatched_at: string;
    }>(
      `SELECT id, trigger_type, recipient, rendered_message, delivery_status, dispatched_at
       FROM notification_dispatches
       WHERE member_id = $1
       ORDER BY dispatched_at DESC
       LIMIT 15`,
      [memberId]
    );

    return { snapshot, cycles, attendance, notifications };
  }

  async registerMember(input: {
    branchId: number;
    fullName: string;
    phone: string;
    email: string;
    planType: PlanType;
    startsOn: string;
    notes: string;
    recordedBy: number;
    now?: Date;
  }): Promise<MemberSnapshot> {
    const fullName = input.fullName.trim();
    if (!fullName) throw new Error("Enter the member's full name.");

    const now = input.now ?? new Date();
    const { dateStr, dateTimeStr } = manilaTodayParts(now);
    const startsOn = /^\d{4}-\d{2}-\d{2}$/.test(input.startsOn) ? input.startsOn : dateStr;
    const expiresOn = computeExpiry(startsOn, input.planType);

    const maxRows = await this.db.query<{ max_id: number | string | null }>(
      "SELECT COALESCE(MAX(id), 0) AS max_id FROM members"
    );
    const nextCode = `TG-${input.branchId}${String(Number(maxRows[0]?.max_id ?? 0) + 1).padStart(3, "0")}`;

    const [created] = await this.db.query<{ id: number }>(
      `INSERT INTO members (branch_id, member_code, full_name, phone, email, joined_on, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        input.branchId,
        nextCode,
        fullName.slice(0, 180),
        input.phone.trim().slice(0, 40),
        input.email.trim().slice(0, 190),
        startsOn,
        input.notes.trim().slice(0, 500),
        dateTimeStr,
      ]
    );

    await this.db.execute(
      `INSERT INTO membership_cycles (member_id, plan_type, starts_on, expires_on, is_renewal, recorded_by, recorded_at)
       VALUES ($1, $2, $3, $4, 0, $5, $6)`,
      [created.id, input.planType, startsOn, expiresOn, input.recordedBy, dateTimeStr]
    );

    const snapshot = await this.findMemberSnapshot(Number(created.id), null, now);
    if (!snapshot) throw new Error("Member created but could not be loaded.");
    return snapshot;
  }

  async updateMember(input: {
    memberId: number;
    allowedBranchId: number | null;
    branchId: number;
    fullName: string;
    phone: string;
    email: string;
    notes: string;
    now?: Date;
  }): Promise<MemberSnapshot> {
    const existing = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, input.now);
    if (!existing) throw new Error("Member not found in your accessible branch.");

    const fullName = input.fullName.trim();
    if (!fullName) throw new Error("Enter the member's full name.");

    const targetBranch = input.allowedBranchId !== null ? input.allowedBranchId : input.branchId;
    await this.db.execute(
      `UPDATE members
       SET branch_id = $1, full_name = $2, phone = $3, email = $4, notes = $5
       WHERE id = $6`,
      [
        targetBranch,
        fullName.slice(0, 180),
        input.phone.trim().slice(0, 40),
        input.email.trim().slice(0, 190),
        input.notes.trim().slice(0, 500),
        input.memberId,
      ]
    );

    const updated = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, input.now);
    if (!updated) throw new Error("Member updated but could not be loaded.");
    return updated;
  }

  async renewMember(input: {
    memberId: number;
    allowedBranchId: number | null;
    planType: PlanType;
    recordedBy: number;
    now?: Date;
  }): Promise<{ member: MemberSnapshot; newExpiry: string }> {
    const now = input.now ?? new Date();
    const { dateStr, dateTimeStr } = manilaTodayParts(now);
    const existing = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, now);
    if (!existing) throw new Error("Member not found in your accessible branch.");

    const effectiveStart = existing.expiresOn > dateStr ? existing.expiresOn : dateStr;
    const newExpiry = computeExpiry(effectiveStart, input.planType);

    await this.db.execute(
      `INSERT INTO membership_cycles (member_id, plan_type, starts_on, expires_on, is_renewal, recorded_by, recorded_at)
       VALUES ($1, $2, $3, $4, 1, $5, $6)`,
      [input.memberId, input.planType, effectiveStart, newExpiry, input.recordedBy, dateTimeStr]
    );

    const refreshed = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, now);
    if (!refreshed) throw new Error("Member renewed but could not be loaded.");
    return { member: refreshed, newExpiry };
  }

  async deleteMember(memberId: number): Promise<void> {
    await this.db.execute("DELETE FROM members WHERE id = $1", [memberId]);
  }

  async recordCheckin(input: {
    query: string;
    allowedBranchId: number | null;
    recordedBy: number;
    now?: Date;
  }): Promise<{ duplicate: boolean; member: MemberSnapshot }> {
    const needle = input.query.trim();
    if (!needle) throw new Error("Enter a member code or name to check in.");

    const now = input.now ?? new Date();
    const { dateStr, dateTimeStr, hour } = manilaTodayParts(now);

    const params: Array<string | number> = [needle.toUpperCase(), needle, `%${needle.toLowerCase()}%`];
    const branchFilter = input.allowedBranchId !== null ? "AND branch_id = $4" : "";
    if (input.allowedBranchId !== null) params.push(input.allowedBranchId);

    const matched = await this.db.query<{ id: number; branch_id: number }>(
      `SELECT id, branch_id
       FROM members
       WHERE (UPPER(member_code) = $1 OR CAST(id AS TEXT) = $2 OR LOWER(full_name) LIKE $3)
       ${branchFilter}
       ORDER BY CASE WHEN UPPER(member_code) = $1 THEN 0 ELSE 1 END, id ASC
       LIMIT 1`,
      params
    );

    if (matched.length === 0) {
      throw new Error(`No member found for "${needle}" in this branch.`);
    }

    const memberId = Number(matched[0].id);
    const memberBranchId = Number(matched[0].branch_id);

    const recent = await this.db.query<{ checked_in_at: string }>(
      "SELECT checked_in_at FROM attendance_logs WHERE member_id = $1 ORDER BY checked_in_at DESC LIMIT 1",
      [memberId]
    );

    if (recent[0]?.checked_in_at) {
      const prevMs = Date.parse(recent[0].checked_in_at.replace(" ", "T") + "+08:00");
      const nowMs = Date.parse(dateTimeStr.replace(" ", "T") + "+08:00");
      if (!Number.isNaN(prevMs) && !Number.isNaN(nowMs) && Math.abs(nowMs - prevMs) < 600_000) {
        const snapshot = await this.findMemberSnapshot(memberId, input.allowedBranchId, now);
        if (!snapshot) throw new Error("Member lookup failed.");
        return { duplicate: true, member: snapshot };
      }
    }

    await this.db.execute(
      `INSERT INTO attendance_logs (member_id, branch_id, checked_in_at, checkin_date, checkin_hour, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [memberId, memberBranchId, dateTimeStr, dateStr, hour, input.recordedBy]
    );

    const snapshot = await this.findMemberSnapshot(memberId, input.allowedBranchId, now);
    if (!snapshot) throw new Error("Member lookup failed.");
    return { duplicate: false, member: snapshot };
  }

  async getDashboard(branchId: number | null, now: Date = new Date()): Promise<DashboardPayload> {
    const { dateStr } = manilaTodayParts(now);
    const monthPrefix = dateStr.slice(0, 7);
    const snapshots = await this.listMemberSnapshots(branchId, now);
    const branches = await this.listBranches();

    const counts = {
      total: snapshots.length,
      activeValid: 0,
      activeMonthly: 0,
      activeAnnual: 0,
      expiring7d: 0,
      expiring3d: 0,
      expiresToday: 0,
      expiringWindow: 0,
      expiredUnrenewed: 0,
      inactive30d: 0,
      newThisMonth: 0,
      returningMembers: 0,
      firstTimeMembers: 0,
    };

    const dueForRenewal: MemberSnapshot[] = [];
    const expiredUnrenewed: MemberSnapshot[] = [];
    const inactive30d: MemberSnapshot[] = [];

    for (const m of snapshots) {
      if (isCurrentlyValid(m.state)) {
        counts.activeValid++;
        if (m.planType === "monthly") counts.activeMonthly++;
        else counts.activeAnnual++;
      }
      if (m.state === "expiring_7d") counts.expiring7d++;
      if (m.state === "expiring_3d") counts.expiring3d++;
      if (m.state === "expires_today") counts.expiresToday++;
      if (m.state === "expiring_7d" || m.state === "expiring_3d" || m.state === "expires_today") {
        counts.expiringWindow++;
        dueForRenewal.push(m);
      }
      if (m.state === "expired") {
        counts.expiredUnrenewed++;
        expiredUnrenewed.push(m);
        dueForRenewal.push(m);
      }
      if (m.isInactive30Days) {
        counts.inactive30d++;
        inactive30d.push(m);
      }
      if (m.joinedOn.startsWith(monthPrefix)) {
        counts.newThisMonth++;
      }
      if (m.isReturning) counts.returningMembers++;
      else counts.firstTimeMembers++;
    }

    dueForRenewal.sort((a, b) => a.daysRemaining - b.daysRemaining);
    inactive30d.sort((a, b) => b.daysSinceActivity - a.daysSinceActivity);

    const attParams: Array<string | number> = [dateStr];
    const branchSql = branchId !== null ? "AND a.branch_id = $2" : "";
    if (branchId !== null) attParams.push(branchId);

    const hourlyRows = await this.db.query<{ checkin_hour: number; visits: number | string }>(
      `SELECT a.checkin_hour, COUNT(*) AS visits
       FROM attendance_logs a
       WHERE a.checkin_date = $1 ${branchSql}
       GROUP BY a.checkin_hour`,
      attParams
    );

    const hourlyMap = new Map<number, number>();
    let todayTotal = 0;
    for (const r of hourlyRows) {
      const v = Number(r.visits);
      todayTotal += v;
      hourlyMap.set(Number(r.checkin_hour), v);
    }

    const hourly: Array<{ hour: number; label: string; visits: number }> = [];
    for (let h = 5; h <= 21; h++) {
      const label = h === 12 ? "12p" : h > 12 ? `${h - 12}p` : `${h}a`;
      hourly.push({ hour: h, label, visits: hourlyMap.get(h) ?? 0 });
    }

    const startTrendDate = addDays(dateStr, -6);
    const trendParams: Array<string | number> = [startTrendDate, dateStr];
    const trendBranchSql = branchId !== null ? "AND a.branch_id = $3" : "";
    if (branchId !== null) trendParams.push(branchId);

    const trendRows = await this.db.query<{ checkin_date: string; visits: number | string }>(
      `SELECT a.checkin_date, COUNT(*) AS visits
       FROM attendance_logs a
       WHERE a.checkin_date BETWEEN $1 AND $2 ${trendBranchSql}
       GROUP BY a.checkin_date`,
      trendParams
    );
    const trendMap = new Map<string, number>();
    for (const r of trendRows) trendMap.set(r.checkin_date, Number(r.visits));

    const dailyTrend: Array<{ date: string; label: string; visits: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(dateStr, -i);
      const [y, m, day] = d.split("-").map(Number);
      const label = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(
        new Date(Date.UTC(y, m - 1, day))
      );
      dailyTrend.push({ date: d, label, visits: trendMap.get(d) ?? 0 });
    }

    const todayLogs = await this.db.query<{
      id: number;
      member_id: number;
      member_code: string;
      full_name: string;
      branch_id: number;
      branch_name: string;
      checked_in_at: string;
    }>(
      `SELECT a.id, a.member_id, m.member_code, m.full_name, a.branch_id, b.name AS branch_name, a.checked_in_at
       FROM attendance_logs a
       INNER JOIN members m ON m.id = a.member_id
       INNER JOIN branches b ON b.id = a.branch_id
       WHERE a.checkin_date = $1 ${branchSql}
       ORDER BY a.checked_in_at DESC, a.id DESC
       LIMIT 30`,
      attParams
    );

    const todayByBranchRows = await this.db.query<{ branch_id: number; visits: number | string }>(
      `SELECT branch_id, COUNT(*) AS visits
       FROM attendance_logs
       WHERE checkin_date = $1
       GROUP BY branch_id`,
      [dateStr]
    );
    const todayByBranch = new Map<number, number>();
    for (const r of todayByBranchRows) todayByBranch.set(Number(r.branch_id), Number(r.visits));

    const branchBreakdown: BranchSummary[] = branches
      .filter((b) => branchId === null || b.id === branchId)
      .map((b) => {
        const members = snapshots.filter((m) => m.branchId === b.id);
        return {
          branchId: b.id,
          branchName: b.name,
          totalMembers: members.length,
          activeValid: members.filter((m) => isCurrentlyValid(m.state)).length,
          expiringSoon: members.filter(
            (m) => m.state === "expiring_7d" || m.state === "expiring_3d" || m.state === "expires_today"
          ).length,
          expired: members.filter((m) => m.state === "expired").length,
          inactive30d: members.filter((m) => m.isInactive30Days).length,
          todayCheckins: todayByBranch.get(b.id) ?? 0,
        };
      });

    return {
      counts,
      attendance: { todayTotal, hourly, dailyTrend },
      branchBreakdown,
      queues: { dueForRenewal, expiredUnrenewed, inactive30d },
      snapshots,
      todayCheckins: todayLogs.map((r) => ({
        id: Number(r.id),
        memberId: Number(r.member_id),
        memberCode: r.member_code,
        fullName: r.full_name,
        branchId: Number(r.branch_id),
        branchName: r.branch_name,
        checkedInAt: r.checked_in_at,
      })),
    };
  }

  async listTemplates(): Promise<MessageTemplate[]> {
    const rows = await this.db.query<{
      trigger_type: string;
      label: string;
      subject: string;
      body_template: string;
      is_enabled: number;
      updated_at: string;
    }>("SELECT trigger_type, label, subject, body_template, is_enabled, updated_at FROM message_templates");

    const order: TriggerType[] = ["expiry_7d", "expiry_3d", "expiry_0d", "inactive_30d"];
    return order
      .map((type) => rows.find((r) => r.trigger_type === type))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => ({
        triggerType: r.trigger_type as TriggerType,
        label: r.label,
        subject: r.subject,
        bodyTemplate: r.body_template,
        isEnabled: Number(r.is_enabled) === 1,
        updatedAt: r.updated_at,
      }));
  }

  async updateTemplate(
    triggerType: TriggerType,
    subject: string,
    bodyTemplate: string,
    isEnabled: boolean
  ): Promise<void> {
    const { dateTimeStr } = manilaTodayParts();
    await this.db.execute(
      `UPDATE message_templates
       SET subject = $1, body_template = $2, is_enabled = $3, updated_at = $4
       WHERE trigger_type = $5`,
      [subject.trim().slice(0, 190), bodyTemplate.trim(), isEnabled ? 1 : 0, dateTimeStr, triggerType]
    );
  }

  async recentDispatches(branchId: number | null, limit = 30): Promise<DispatchLog[]> {
    const params: Array<number> = [];
    const whereClause = branchId !== null ? "WHERE m.branch_id = $1" : "";
    if (branchId !== null) params.push(branchId);
    params.push(limit);
    const limitParam = branchId !== null ? "$2" : "$1";

    const rows = await this.db.query<{
      id: number;
      member_id: number;
      branch_id: number;
      branch_name: string;
      member_code: string;
      full_name: string;
      trigger_type: string;
      anchor_date: string;
      recipient: string;
      subject: string;
      rendered_message: string;
      delivery_status: string;
      provider_note: string;
      dispatched_at: string;
    }>(
      `SELECT d.id, d.member_id, m.branch_id, b.name AS branch_name, m.member_code, m.full_name,
              d.trigger_type, d.anchor_date, d.recipient, d.subject, d.rendered_message,
              d.delivery_status, d.provider_note, d.dispatched_at
       FROM notification_dispatches d
       INNER JOIN members m ON m.id = d.member_id
       INNER JOIN branches b ON b.id = m.branch_id
       ${whereClause}
       ORDER BY d.dispatched_at DESC, d.id DESC
       LIMIT ${limitParam}`,
      params
    );

    return rows.map((r) => ({
      id: Number(r.id),
      memberId: Number(r.member_id),
      branchId: Number(r.branch_id),
      branchName: r.branch_name,
      memberCode: r.member_code,
      fullName: r.full_name,
      triggerType: r.trigger_type as TriggerType,
      anchorDate: r.anchor_date,
      recipient: r.recipient,
      subject: r.subject,
      renderedMessage: r.rendered_message,
      deliveryStatus: r.delivery_status,
      providerNote: r.provider_note,
      dispatchedAt: r.dispatched_at,
    }));
  }

  async runAutomatedReminders(branchId: number | null, now: Date = new Date()) {
    const templates = await this.listTemplates();
    const tplMap = new Map(templates.map((t) => [t.triggerType, t]));
    const snapshots = await this.listMemberSnapshots(branchId, now);

    const summary = {
      evaluatedMembers: snapshots.length,
      dispatched: 0,
      skippedAlreadySent: 0,
      skippedDisabledOrMissing: 0,
    };

    for (const member of snapshots) {
      const triggers: Array<[TriggerType, string]> = [];
      if (member.daysRemaining === 7) triggers.push(["expiry_7d", member.expiresOn]);
      else if (member.daysRemaining === 3) triggers.push(["expiry_3d", member.expiresOn]);
      else if (member.daysRemaining === 0) triggers.push(["expiry_0d", member.expiresOn]);
      if (member.isInactive30Days && member.daysRemaining !== 0) {
        triggers.push(["inactive_30d", member.activityAnchorDate]);
      }

      for (const [trigger, anchor] of triggers) {
        const tpl = tplMap.get(trigger);
        if (!tpl || !tpl.isEnabled || !member.email) {
          summary.skippedDisabledOrMissing++;
          continue;
        }
        const status = await this.dispatchEmailIdempotent(member, trigger, anchor, tpl.subject, tpl.bodyTemplate, now);
        if (status === "dispatched") summary.dispatched++;
        else if (status === "duplicate") summary.skippedAlreadySent++;
        else summary.skippedDisabledOrMissing++;
      }
    }

    return summary;
  }

  async sendManualReminder(
    memberId: number,
    allowedBranchId: number | null,
    triggerType: TriggerType,
    now: Date = new Date()
  ): Promise<{ sent: boolean; live: boolean; memberName: string }> {
    const member = await this.findMemberSnapshot(memberId, allowedBranchId, now);
    if (!member) throw new Error("Member not found.");
    if (!member.email) throw new Error("This member has no email address on file.");

    const templates = await this.listTemplates();
    const tpl = templates.find((t) => t.triggerType === triggerType);
    if (!tpl) throw new Error("Template not found.");

    const { dateTimeStr } = manilaTodayParts(now);
    const anchor = `manual-${dateTimeStr.replace(/[- :]/g, "")}`;
    const result = await this.dispatchEmailIdempotent(member, triggerType, anchor, tpl.subject, tpl.bodyTemplate, now);
    return {
      sent: result === "dispatched",
      live: Boolean(process.env.RESEND_API_KEY),
      memberName: member.fullName,
    };
  }

  private async dispatchEmailIdempotent(
    member: MemberSnapshot,
    triggerType: TriggerType,
    anchorDate: string,
    subjectTpl: string,
    bodyTpl: string,
    now: Date
  ): Promise<"dispatched" | "duplicate" | "skipped"> {
    if (!member.email) return "skipped";

    const existing = await this.db.query<{ id: number }>(
      `SELECT id FROM notification_dispatches
       WHERE member_id = $1 AND trigger_type = $2 AND anchor_date = $3
       LIMIT 1`,
      [member.id, triggerType, anchorDate]
    );
    if (existing.length > 0) return "duplicate";

    const gymName = process.env.GYM_NAME || "TOHLDA Fitness Gym";
    const subject = renderTemplateString(subjectTpl, member, gymName);
    const body = renderTemplateString(bodyTpl, member, gymName);
    const delivery = await sendFreeResendEmail(member.email, subject, body);
    const { dateTimeStr } = manilaTodayParts(now);

    await this.db.execute(
      `INSERT INTO notification_dispatches
        (member_id, trigger_type, anchor_date, recipient, subject, rendered_message, delivery_status, provider_note, dispatched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (member_id, trigger_type, anchor_date) DO NOTHING`,
      [
        member.id,
        triggerType,
        anchorDate,
        member.email,
        subject,
        body,
        delivery.status,
        delivery.note,
        dateTimeStr,
      ]
    );

    return "dispatched";
  }

  async exportMembersCsv(branchId: number | null, now: Date = new Date()): Promise<string> {
    const snapshots = await this.listMemberSnapshots(branchId, now);
    const headers = [
      "Member Code",
      "Full Name",
      "Branch",
      "Phone",
      "Email",
      "Plan",
      "Status",
      "Days Remaining",
      "Joined On",
      "Cycle Start",
      "Expires On",
      "Last Check-in",
      "Total Visits",
      "Inactive 30d+",
      "Notes",
    ];
    const rows = snapshots.map((m) => [
      m.memberCode,
      m.fullName,
      m.branchName,
      m.phone,
      m.email,
      m.planType,
      m.state,
      m.daysRemaining,
      m.joinedOn,
      m.startsOn,
      m.expiresOn,
      m.lastCheckinAt ?? "Never",
      m.totalCheckins,
      m.isInactive30Days ? "Yes" : "No",
      m.notes,
    ]);
    return toCsv(headers, rows);
  }

  async exportAttendanceCsv(branchId: number | null): Promise<string> {
    const params: Array<number> = [];
    const whereClause = branchId !== null ? "WHERE a.branch_id = $1" : "";
    if (branchId !== null) params.push(branchId);

    const rows = await this.db.query<{
      checked_in_at: string;
      branch_name: string;
      member_code: string;
      full_name: string;
    }>(
      `SELECT a.checked_in_at, b.name AS branch_name, m.member_code, m.full_name
       FROM attendance_logs a
       INNER JOIN branches b ON b.id = a.branch_id
       INNER JOIN members m ON m.id = a.member_id
       ${whereClause}
       ORDER BY a.checked_in_at DESC
       LIMIT 2000`,
      params
    );

    return toCsv(
      ["Checked In At", "Branch", "Member Code", "Full Name"],
      rows.map((r) => [r.checked_in_at, r.branch_name, r.member_code, r.full_name])
    );
  }

  async exportFullBackupJson(): Promise<Record<string, unknown>> {
    const { dateTimeStr } = manilaTodayParts();
    const [branches, users, members, cycles, attendance, templates, dispatches] = await Promise.all([
      this.db.query("SELECT * FROM branches ORDER BY id ASC"),
      this.db.query("SELECT id, email, full_name, role, branch_id, is_active, created_at FROM users ORDER BY id ASC"),
      this.db.query("SELECT * FROM members ORDER BY id ASC"),
      this.db.query("SELECT * FROM membership_cycles ORDER BY id ASC"),
      this.db.query("SELECT * FROM attendance_logs ORDER BY id ASC"),
      this.db.query("SELECT * FROM message_templates ORDER BY trigger_type ASC"),
      this.db.query("SELECT * FROM notification_dispatches ORDER BY id ASC"),
    ]);

    return {
      exportedAt: dateTimeStr,
      app: "TOHLDA Fitness Gym Member Login & Profile System",
      counts: {
        branches: branches.length,
        users: users.length,
        members: members.length,
        membershipCycles: cycles.length,
        attendanceLogs: attendance.length,
        notificationDispatches: dispatches.length,
      },
      data: { branches, users, members, cycles, attendance, templates, dispatches },
    };
  }
}

async function sendFreeResendEmail(
  to: string,
  subject: string,
  text: string
): Promise<{ status: string; note: string }> {
  const apiKey = process.env.RESEND_API_KEY || "";
  if (!apiKey) {
    return {
      status: "preview_outbox",
      note: "Preview only (add RESEND_API_KEY in Vercel env for free live email)",
    };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "TOHLDA Gym <hello@tohldagym.ph>",
        to: [to],
        subject,
        text,
      }),
    });
    if (!res.ok) {
      return { status: "failed", note: `Resend HTTP ${res.status}` };
    }
    return { status: "sent_live", note: "Delivered via Resend free tier" };
  } catch (err) {
    return { status: "failed", note: err instanceof Error ? err.message : "Network error" };
  }
}
