import crypto from "node:crypto";
import { burnPasswordCheck, hashPassword, verifyPassword } from "./auth.ts";
import { UserError, validatePassword } from "./config.ts";
import type { DbAdapter } from "./db.ts";
import {
  type Branch,
  type DispatchLog,
  type MemberRow,
  type MemberSnapshot,
  type MemberTier,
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
  memberTierLabel,
  parseMemberTier,
  parsePlanType,
  planLabel,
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
  needAttention: number;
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
    checkedOutAt: string;
    planType: PlanType;
    memberTier: MemberTier;
  }>;
}

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 5;
export const ADDRESS_MAX_FAILURES = 40;

function maxFailuresFor(key: string): number {
  return key.startsWith("ip:") || key.startsWith("kiosk-ip:") || key.startsWith("signup-ip:")
    ? ADDRESS_MAX_FAILURES
    : LOGIN_MAX_FAILURES;
}
export const RENEW_COOLDOWN_MS = 30_000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+()\-\s.]{0,40}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function cleanContact(input: { phone: string; email: string }): { phone: string; email: string } {
  const phone = input.phone.trim();
  const email = input.email.trim();
  if (!PHONE_PATTERN.test(phone)) throw new UserError("Phone numbers can only contain digits, spaces, + ( ) - and .");
  if (email && (email.length > 190 || !EMAIL_PATTERN.test(email))) {
    throw new UserError("Enter a valid email address or leave it blank.");
  }
  return { phone, email };
}

function isRealDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export type SignupStatus = "new" | "reviewing" | "approved" | "declined";

export interface SignupRequest {
  id: number;
  branchId: number;
  branchName: string;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  address: string;
  medicalConditions: string;
  allergies: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  planInterest: PlanType;
  note: string;
  status: SignupStatus;
  hasPhoto: boolean;
  createdAt: string;
  handledAt: string;
  handledByName: string | null;
  memberId: number | null;
  declineReason: string;
}

export const SIGNUP_PHOTO_MAX_BYTES = 180_000;
export const SIGNUP_RETENTION_DAYS = 30;

export function parseSignupPhoto(dataUrl: string): string {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new UserError("Take a photo with the camera to continue.");
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length < 2_000) throw new UserError("That photo looks empty. Try again.");
  if (bytes.length > SIGNUP_PHOTO_MAX_BYTES) throw new UserError("That photo is too large. Try again.");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new UserError("That photo is not a valid image.");
  return dataUrl;
}

export class GymRepository {
  private readonly db: DbAdapter;

  constructor(db: DbAdapter) {
    this.db = db;
  }

  async checkLoginThrottle(keys: string[], nowMs: number = Date.now()): Promise<number> {
    let waitMs = 0;
    for (const key of keys) {
      const rows = await this.db.query<{ locked_until_ms: number | string }>(
        "SELECT locked_until_ms FROM login_attempts WHERE throttle_key = $1",
        [key]
      );
      const lockedUntil = Number(rows[0]?.locked_until_ms ?? 0);
      if (lockedUntil > nowMs) waitMs = Math.max(waitMs, lockedUntil - nowMs);
    }
    return waitMs;
  }

  async recordLoginFailure(keys: string[], nowMs: number = Date.now()): Promise<void> {
    for (const key of keys) {
      const rows = await this.db.query<{ failures: number | string; window_started_ms: number | string }>(
        "SELECT failures, window_started_ms FROM login_attempts WHERE throttle_key = $1",
        [key]
      );
      const row = rows[0];
      const windowStart = Number(row?.window_started_ms ?? 0);
      const inWindow = row !== undefined && nowMs - windowStart < LOGIN_WINDOW_MS;
      const failures = (inWindow ? Number(row.failures) : 0) + 1;
      const lockedUntil = failures >= maxFailuresFor(key) ? nowMs + LOGIN_LOCK_MS : 0;
      await this.db.execute(
        `INSERT INTO login_attempts (throttle_key, failures, window_started_ms, locked_until_ms)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (throttle_key) DO UPDATE
         SET failures = $2, window_started_ms = $3, locked_until_ms = $4`,
        [key, failures, inWindow ? windowStart : nowMs, lockedUntil]
      );
    }
  }

  async clearLoginFailures(keys: string[]): Promise<void> {
    for (const key of keys) {
      await this.db.execute("DELETE FROM login_attempts WHERE throttle_key = $1", [key]);
    }
  }

  async getSessionUser(userId: number, expectedVersion?: number): Promise<SessionUser | null> {
    const rows = await this.db.query<{
      id: number;
      email: string;
      full_name: string;
      role: string;
      branch_id: number | null;
      branch_name: string | null;
      is_active: number;
      session_version: number;
    }>(
      `SELECT u.id, u.email, u.full_name, u.role, u.branch_id, b.name AS branch_name, u.is_active, u.session_version
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE u.id = $1`,
      [userId]
    );
    const user = rows[0];
    if (!user || Number(user.is_active) !== 1) return null;
    if (expectedVersion !== undefined && Number(user.session_version) !== expectedVersion) return null;
    return {
      id: Number(user.id),
      email: user.email,
      fullName: user.full_name,
      role: user.role === "admin" ? "admin" : "staff",
      branchId: user.branch_id === null ? null : Number(user.branch_id),
      branchName: user.branch_name ?? null,
      sessionVersion: Number(user.session_version),
    };
  }

  async changeOwnPassword(userId: number, currentPassword: string, newPassword: string): Promise<void> {
    const rows = await this.db.query<{ email: string; password_hash: string }>(
      "SELECT email, password_hash FROM users WHERE id = $1 AND is_active = 1",
      [userId]
    );
    const user = rows[0];
    if (!user || !verifyPassword(currentPassword, user.password_hash)) {
      throw new UserError("The current password is not correct.", 403);
    }
    validatePassword(newPassword, user.email);
    if (newPassword === currentPassword) {
      throw new UserError("Choose a password you have not used just now.");
    }
    await this.db.execute("UPDATE users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2", [
      hashPassword(newPassword),
      userId,
    ]);
  }

  async resetStaffPassword(userId: number, newPassword: string): Promise<void> {
    const rows = await this.db.query<{ email: string }>("SELECT email FROM users WHERE id = $1", [userId]);
    if (!rows[0]) throw new UserError("Staff account not found.", 404);
    validatePassword(newPassword, rows[0].email);
    await this.db.execute("UPDATE users SET password_hash = $1, session_version = session_version + 1 WHERE id = $2", [
      hashPassword(newPassword),
      userId,
    ]);
  }

  async authenticate(email: string, password: string): Promise<SessionUser | null> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password || password.length > 200) return null;

    const rows = await this.db.query<{
      id: number;
      email: string;
      password_hash: string;
      full_name: string;
      role: string;
      branch_id: number | null;
      branch_name: string | null;
      is_active: number;
      session_version: number;
    }>(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.branch_id, b.name AS branch_name, u.is_active, u.session_version
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE LOWER(u.email) = $1
       LIMIT 1`,
      [normalized]
    );

    const user = rows[0];
    if (!user) {
      burnPasswordCheck(password);
      return null;
    }
    const passwordOk = verifyPassword(password, user.password_hash);
    if (!passwordOk || Number(user.is_active) !== 1) return null;

    return {
      id: Number(user.id),
      email: user.email,
      fullName: user.full_name,
      role: user.role === "admin" ? "admin" : "staff",
      branchId: user.branch_id === null ? null : Number(user.branch_id),
      branchName: user.branch_name ?? null,
      sessionVersion: Number(user.session_version),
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
    if (!cleanName) throw new UserError("Branch name is required.");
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
    if (!EMAIL_PATTERN.test(email) || email.length > 190) throw new UserError("Enter a valid staff email address.");
    validatePassword(input.password, email);
    if (!fullName) throw new UserError("Enter the staff member's full name.");
    if (input.role === "staff") {
      if (!input.branchId) throw new UserError("Front-desk staff accounts must be assigned to a branch.");
      await this.requireBranch(input.branchId);
    }

    const existing = await this.db.query<{ id: number }>(
      "SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [email]
    );
    if (existing.length > 0) {
      throw new UserError("An account with that email already exists.");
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
      throw new UserError("You cannot disable your own account.");
    }
    const target = await this.db.query<{ role: string; is_active: number }>(
      "SELECT role, is_active FROM users WHERE id = $1",
      [userId]
    );
    if (!target[0]) throw new UserError("Staff account not found.", 404);
    if (!active && target[0].role === "admin" && Number(target[0].is_active) === 1) {
      const others = await this.db.query<{ count: number | string }>(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id <> $1",
        [userId]
      );
      if (Number(others[0]?.count ?? 0) === 0) {
        throw new UserError("Keep at least one active admin account.");
      }
    }
    await this.db.execute("UPDATE users SET is_active = $1 WHERE id = $2", [active ? 1 : 0, userId]);
  }

  async assertPhoneFree(phone: string, exceptMemberId: number | null): Promise<void> {
    const digits = phone.replace(/\D/g, "");
    if (!digits) return;
    const rows = await this.db.query<{ id: number }>(
      `SELECT id FROM members
       WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', ''), ')', ''), '.', '') = $1
         AND id <> $2
       LIMIT 1`,
      [phone.replace(/[\s\-().]/g, ""), exceptMemberId ?? 0]
    );
    if (rows[0]) throw new UserError("Another member already uses that phone number.");
  }

  async issueMemberPin(memberId: number, allowedBranchId: number | null): Promise<string> {
    const member = await this.findMemberSnapshot(memberId, allowedBranchId);
    if (!member) throw new UserError("Member not found in your accessible branch.", 404);
    const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    await this.db.execute("UPDATE members SET pin_hash = $1 WHERE id = $2", [hashPassword(pin), memberId]);
    return pin;
  }

  async findMemberForLogin(identifier: string): Promise<{ id: number; pinHash: string } | null> {
    const raw = identifier.trim();
    if (!raw || raw.length > 80) return null;
    const compactPhone = raw.replace(/[\s\-().]/g, "");
    const rows = await this.db.query<{ id: number; pin_hash: string }>(
      `SELECT id, pin_hash FROM members
       WHERE UPPER(member_code) = $1
          OR (phone <> '' AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', ''), ')', ''), '.', '') = $2)
       LIMIT 2`,
      [raw.toUpperCase(), compactPhone]
    );
    return rows.length === 1 ? { id: Number(rows[0].id), pinHash: rows[0].pin_hash } : null;
  }

  async authenticateMember(identifier: string, pin: string): Promise<{ id: number } | null> {
    if (!/^\d{6}$/.test(pin)) {
      burnPasswordCheck(pin);
      return null;
    }
    const candidate = await this.findMemberForLogin(identifier);
    if (!candidate || !candidate.pinHash) {
      burnPasswordCheck(pin);
      return null;
    }
    return verifyPassword(pin, candidate.pinHash) ? { id: candidate.id } : null;
  }

  async createSignupRequest(input: {
    branchId: number;
    fullName: string;
    phone: string;
    email: string;
    dateOfBirth?: string;
    address?: string;
    medicalConditions?: string;
    allergies?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    planInterest: string;
    note: string;
    photo: string;
    consent: boolean;
    now?: Date;
  }): Promise<number> {
    if (!input.consent) throw new UserError("Please agree to the waiver and photo notice to continue.");
    const fullName = input.fullName.trim().replace(/\s+/g, " ");
    if (fullName.length < 2) throw new UserError("Enter your full name.");
    if (fullName.length > 180) throw new UserError("That name is too long.");
    const contact = cleanContact(input);
    if (!contact.phone && !contact.email) throw new UserError("Enter a phone number or an email so the front desk can reach you.");
    const dob = (input.dateOfBirth ?? "").trim();
    if (dob && !isRealDate(dob)) throw new UserError("Enter a valid date of birth or leave it blank.");
    const emPhone = (input.emergencyContactPhone ?? "").trim();
    if (emPhone && !PHONE_PATTERN.test(emPhone)) throw new UserError("Emergency contact number contains invalid characters.");
    const photo = parseSignupPhoto(input.photo);
    await this.requireBranch(input.branchId);
    const { dateTimeStr } = manilaTodayParts(input.now ?? new Date());
    const rows = await this.db.query<{ id: number }>(
      `INSERT INTO signup_requests (
         branch_id, full_name, phone, email, date_of_birth, address, medical_conditions, allergies,
         emergency_contact_name, emergency_contact_phone, plan_interest, note, photo, consent_at, status, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'new', $14) RETURNING id`,
      [
        input.branchId,
        fullName,
        contact.phone,
        contact.email,
        dob,
        (input.address ?? "").trim().slice(0, 260),
        (input.medicalConditions ?? "").trim().slice(0, 300),
        (input.allergies ?? "").trim().slice(0, 240),
        (input.emergencyContactName ?? "").trim().slice(0, 160),
        emPhone.slice(0, 40),
        parsePlanType(input.planInterest),
        input.note.trim().slice(0, 300),
        photo,
        dateTimeStr,
      ]
    );
    return Number(rows[0].id);
  }

  async listSignupRequests(branchId: number | null, includeClosed: boolean): Promise<SignupRequest[]> {
    const params: number[] = [];
    const clauses: string[] = [];
    if (branchId !== null) {
      params.push(branchId);
      clauses.push(`s.branch_id = $${params.length}`);
    }
    if (!includeClosed) clauses.push("s.status IN ('new', 'reviewing')");
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await this.db.query<{
      id: number;
      branch_id: number;
      branch_name: string;
      full_name: string;
      phone: string;
      email: string;
      date_of_birth: string;
      address: string;
      medical_conditions: string;
      allergies: string;
      emergency_contact_name: string;
      emergency_contact_phone: string;
      plan_interest: string;
      note: string;
      status: string;
      photo: string;
      created_at: string;
      handled_at: string;
      handled_by_name: string | null;
      member_id: number | null;
      decline_reason: string;
    }>(
      `SELECT s.id, s.branch_id, b.name AS branch_name, s.full_name, s.phone, s.email,
              s.date_of_birth, s.address, s.medical_conditions, s.allergies,
              s.emergency_contact_name, s.emergency_contact_phone,
              s.plan_interest, s.note,
              s.status, s.created_at, s.handled_at, u.full_name AS handled_by_name, s.member_id, s.decline_reason,
              CASE WHEN s.photo <> '' THEN 'y' ELSE '' END AS photo
       FROM signup_requests s
       INNER JOIN branches b ON b.id = s.branch_id
       LEFT JOIN users u ON u.id = s.handled_by
       ${where}
       ORDER BY CASE WHEN s.status IN ('new', 'reviewing') THEN 0 ELSE 1 END, s.created_at ASC, s.id ASC
       LIMIT 200`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      branchId: Number(r.branch_id),
      branchName: r.branch_name,
      fullName: r.full_name,
      phone: r.phone,
      email: r.email,
      dateOfBirth: r.date_of_birth ?? "",
      address: r.address ?? "",
      medicalConditions: r.medical_conditions ?? "",
      allergies: r.allergies ?? "",
      emergencyContactName: r.emergency_contact_name ?? "",
      emergencyContactPhone: r.emergency_contact_phone ?? "",
      planInterest: parsePlanType(r.plan_interest),
      note: r.note,
      status: r.status as SignupStatus,
      hasPhoto: r.photo === "y",
      createdAt: r.created_at,
      handledAt: r.handled_at,
      handledByName: r.handled_by_name,
      memberId: r.member_id === null ? null : Number(r.member_id),
      declineReason: r.decline_reason,
    }));
  }

  async countOpenSignups(branchId: number | null): Promise<number> {
    const rows = await this.db.query<{ count: number | string }>(
      branchId === null
        ? "SELECT COUNT(*) AS count FROM signup_requests WHERE status IN ('new', 'reviewing')"
        : "SELECT COUNT(*) AS count FROM signup_requests WHERE status IN ('new', 'reviewing') AND branch_id = $1",
      branchId === null ? [] : [branchId]
    );
    return Number(rows[0]?.count ?? 0);
  }

  private async loadSignup(id: number, allowedBranchId: number | null) {
    const rows = await this.db.query<{
      id: number;
      branch_id: number;
      full_name: string;
      phone: string;
      email: string;
      date_of_birth: string;
      address: string;
      medical_conditions: string;
      allergies: string;
      emergency_contact_name: string;
      emergency_contact_phone: string;
      consent_at: string;
      plan_interest: string;
      note: string;
      status: string;
      photo: string;
    }>(
      `SELECT id, branch_id, full_name, phone, email, date_of_birth, address, medical_conditions, allergies,
              emergency_contact_name, emergency_contact_phone, consent_at, plan_interest, note, status, photo
       FROM signup_requests WHERE id = $1`,
      [id]
    );
    const row = rows[0];
    if (!row || (allowedBranchId !== null && Number(row.branch_id) !== allowedBranchId)) {
      throw new UserError("Sign-up request not found.", 404);
    }
    return row;
  }

  async getSignupPhoto(id: number, allowedBranchId: number | null): Promise<Buffer | null> {
    const row = await this.loadSignup(id, allowedBranchId);
    const match = /^data:image\/jpeg;base64,(.+)$/.exec(row.photo);
    return match ? Buffer.from(match[1], "base64") : null;
  }

  async getMemberPhoto(memberId: number, allowedBranchId: number | null): Promise<Buffer | null> {
    const rows = await this.db.query<{ branch_id: number; photo: string }>(
      "SELECT branch_id, photo FROM members WHERE id = $1",
      [memberId]
    );
    const row = rows[0];
    if (!row || (allowedBranchId !== null && Number(row.branch_id) !== allowedBranchId)) return null;
    const match = /^data:image\/jpeg;base64,(.+)$/.exec(row.photo);
    return match ? Buffer.from(match[1], "base64") : null;
  }

  async startSignupReview(id: number, allowedBranchId: number | null, staffId: number): Promise<void> {
    const row = await this.loadSignup(id, allowedBranchId);
    if (row.status !== "new") return;
    const { dateTimeStr } = manilaTodayParts();
    await this.db.execute(
      "UPDATE signup_requests SET status = 'reviewing', handled_by = $1, handled_at = $2 WHERE id = $3 AND status = 'new'",
      [staffId, dateTimeStr, id]
    );
  }

  async approveSignup(input: {
    id: number;
    allowedBranchId: number | null;
    planType: PlanType;
    startsOn: string;
    staffId: number;
  }): Promise<{ member: MemberSnapshot; pin: string }> {
    const row = await this.loadSignup(input.id, input.allowedBranchId);
    if (row.status === "approved" || row.status === "declined") {
      throw new UserError("That request has already been closed.", 409);
    }
    const { dateTimeStr } = manilaTodayParts();
    const claimed = await this.db.query<{ id: number }>(
      "UPDATE signup_requests SET status = 'approved', handled_by = $1, handled_at = $2 WHERE id = $3 AND status IN ('new', 'reviewing') RETURNING id",
      [input.staffId, dateTimeStr, input.id]
    );
    if (claimed.length === 0) throw new UserError("That request has already been closed.", 409);
    try {
      const member = await this.registerMember({
        branchId: Number(row.branch_id),
        fullName: row.full_name,
        phone: row.phone,
        email: row.email,
        dateOfBirth: row.date_of_birth ?? "",
        address: row.address ?? "",
        medicalConditions: row.medical_conditions ?? "",
        allergies: row.allergies ?? "",
        emergencyContactName: row.emergency_contact_name ?? "",
        emergencyContactPhone: row.emergency_contact_phone ?? "",
        waiverAcceptedAt: row.consent_at ?? dateTimeStr,
        planType: input.planType,
        startsOn: input.startsOn,
        notes: row.note,
        recordedBy: input.staffId,
      });
      await this.db.execute("UPDATE members SET photo = $1 WHERE id = $2", [row.photo, member.id]);
      await this.db.execute("UPDATE signup_requests SET member_id = $1, photo = '' WHERE id = $2", [member.id, input.id]);
      const pin = await this.issueMemberPin(member.id, null);
      return { member, pin };
    } catch (err) {
      await this.db.execute(
        "UPDATE signup_requests SET status = 'reviewing' WHERE id = $1 AND member_id IS NULL",
        [input.id]
      );
      throw err;
    }
  }

  async declineSignup(id: number, allowedBranchId: number | null, staffId: number, reason: string): Promise<void> {
    const row = await this.loadSignup(id, allowedBranchId);
    if (row.status === "approved" || row.status === "declined") {
      throw new UserError("That request has already been closed.", 409);
    }
    const { dateTimeStr } = manilaTodayParts();
    await this.db.execute(
      `UPDATE signup_requests
       SET status = 'declined', handled_by = $1, handled_at = $2, decline_reason = $3, photo = ''
       WHERE id = $4`,
      [staffId, dateTimeStr, reason.trim().slice(0, 300), id]
    );
  }

  async purgeStaleSignups(now: Date = new Date()): Promise<number> {
    const { dateStr } = manilaTodayParts(now);
    const cutoff = `${addDays(dateStr, -SIGNUP_RETENTION_DAYS)} 00:00:00`;
    const stale = await this.db.query<{ id: number }>(
      "SELECT id FROM signup_requests WHERE created_at < $1 AND (status IN ('new', 'reviewing') OR photo <> '')",
      [cutoff]
    );
    for (const row of stale) {
      await this.db.execute(
        "UPDATE signup_requests SET photo = '', status = CASE WHEN status IN ('new', 'reviewing') THEN 'declined' ELSE status END, decline_reason = CASE WHEN status IN ('new', 'reviewing') THEN 'Expired without review' ELSE decline_reason END WHERE id = $1",
        [row.id]
      );
    }
    return stale.length;
  }

  async requireBranch(branchId: number): Promise<void> {
    if (!Number.isInteger(branchId) || branchId <= 0) throw new UserError("Choose a valid branch.");
    const rows = await this.db.query<{ id: number }>("SELECT id FROM branches WHERE id = $1", [branchId]);
    if (!rows[0]) throw new UserError("Choose a valid branch.");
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
          m.date_of_birth,
          m.address,
          m.medical_conditions,
          m.allergies,
          m.emergency_contact_name,
          m.emergency_contact_phone,
          m.waiver_accepted_at,
          m.member_tier,
          m.annual_enrolled_on,
          m.annual_expires_on,
          m.joined_on,
          m.notes,
          latest.plan_type,
          latest.starts_on,
          latest.expires_on,
          latest.sessions_total,
          latest.sessions_remaining,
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
      checked_out_at: string;
      branch_name: string;
    }>(
      `SELECT a.id, a.checked_in_at, a.checked_out_at, b.name AS branch_name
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
    dateOfBirth?: string;
    address?: string;
    medicalConditions?: string;
    allergies?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    waiverAcceptedAt?: string;
    memberTier?: MemberTier;
    annualEnrolledOn?: string;
    annualExpiresOn?: string;
    consumableSessions?: number | null;
    planType: PlanType;
    startsOn: string;
    notes: string;
    recordedBy: number;
    now?: Date;
  }): Promise<MemberSnapshot> {
    const fullName = input.fullName.trim();
    if (!fullName) throw new UserError("Enter the member's full name.");

    const now = input.now ?? new Date();
    const { dateStr, dateTimeStr } = manilaTodayParts(now);
    if (input.startsOn && !isRealDate(input.startsOn)) throw new UserError("Enter a valid start date.");
    const dob = (input.dateOfBirth ?? "").trim();
    if (dob && !isRealDate(dob)) throw new UserError("Enter a valid date of birth or leave it blank.");
    const annualEnrolled = (input.annualEnrolledOn ?? "").trim();
    if (annualEnrolled && !isRealDate(annualEnrolled)) throw new UserError("Enter a valid annual enrollment date.");
    const annualExpires = (input.annualExpiresOn ?? "").trim();
    if (annualExpires && !isRealDate(annualExpires)) throw new UserError("Enter a valid annual validity date.");
    const emPhone = (input.emergencyContactPhone ?? "").trim();
    if (emPhone && !PHONE_PATTERN.test(emPhone)) throw new UserError("Emergency contact number contains invalid characters.");

    const startsOn = input.startsOn || dateStr;
    const planType = parsePlanType(input.planType);
    const expiresOn = computeExpiry(startsOn, planType);
    const contact = cleanContact(input);
    const tier = parseMemberTier(input.memberTier);
    const sessionsTotal =
      planType === "consumable"
        ? Math.max(1, Math.min(365, Number(input.consumableSessions || 10)))
        : null;
    await this.requireBranch(input.branchId);
    if (contact.phone) await this.assertPhoneFree(contact.phone, null);

    const placeholderCode = `NEW-${crypto.randomUUID()}`;
    const [created] = await this.db.query<{ id: number }>(
      `INSERT INTO members (
         branch_id, member_code, full_name, phone, email, date_of_birth, address, medical_conditions, allergies,
         emergency_contact_name, emergency_contact_phone, waiver_accepted_at, member_tier,
         annual_enrolled_on, annual_expires_on, joined_on, notes, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING id`,
      [
        input.branchId,
        placeholderCode,
        fullName.slice(0, 180),
        contact.phone,
        contact.email,
        dob,
        (input.address ?? "").trim().slice(0, 260),
        (input.medicalConditions ?? "").trim().slice(0, 300),
        (input.allergies ?? "").trim().slice(0, 240),
        (input.emergencyContactName ?? "").trim().slice(0, 160),
        emPhone.slice(0, 40),
        (input.waiverAcceptedAt ?? "").trim().slice(0, 32),
        tier,
        annualEnrolled,
        annualExpires,
        startsOn,
        input.notes.trim().slice(0, 500),
        dateTimeStr,
      ]
    );
    await this.db.execute("UPDATE members SET member_code = $1 WHERE id = $2", [
      `TG-${input.branchId}${String(Number(created.id)).padStart(3, "0")}`,
      created.id,
    ]);

    await this.db.execute(
      `INSERT INTO membership_cycles (member_id, plan_type, starts_on, expires_on, sessions_total, sessions_remaining, is_renewal, recorded_by, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8)`,
      [created.id, planType, startsOn, expiresOn, sessionsTotal, sessionsTotal, input.recordedBy, dateTimeStr]
    );

    const snapshot = await this.findMemberSnapshot(Number(created.id), null, now);
    if (!snapshot) throw new UserError("Member created but could not be loaded.");
    return snapshot;
  }

  async updateMember(input: {
    memberId: number;
    allowedBranchId: number | null;
    branchId: number;
    fullName: string;
    phone: string;
    email: string;
    dateOfBirth?: string;
    address?: string;
    medicalConditions?: string;
    allergies?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    memberTier?: MemberTier;
    annualEnrolledOn?: string;
    annualExpiresOn?: string;
    notes: string;
    now?: Date;
  }): Promise<MemberSnapshot> {
    const existing = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, input.now);
    if (!existing) throw new UserError("Member not found in your accessible branch.");

    const fullName = input.fullName.trim();
    if (!fullName) throw new UserError("Enter the member's full name.");

    const dob = input.dateOfBirth !== undefined ? input.dateOfBirth.trim() : existing.dateOfBirth;
    if (dob && !isRealDate(dob)) throw new UserError("Enter a valid date of birth or leave it blank.");
    const annualEnrolled = input.annualEnrolledOn !== undefined ? input.annualEnrolledOn.trim() : existing.annualEnrolledOn;
    if (annualEnrolled && !isRealDate(annualEnrolled)) throw new UserError("Enter a valid annual enrollment date.");
    const annualExpires = input.annualExpiresOn !== undefined ? input.annualExpiresOn.trim() : existing.annualExpiresOn;
    if (annualExpires && !isRealDate(annualExpires)) throw new UserError("Enter a valid annual validity date.");
    const emPhone = input.emergencyContactPhone !== undefined ? input.emergencyContactPhone.trim() : existing.emergencyContactPhone;
    if (emPhone && !PHONE_PATTERN.test(emPhone)) throw new UserError("Emergency contact number contains invalid characters.");

    const targetBranch = input.allowedBranchId !== null ? input.allowedBranchId : input.branchId;
    await this.requireBranch(targetBranch);
    const contact = cleanContact(input);
    if (contact.phone) await this.assertPhoneFree(contact.phone, input.memberId);
    await this.db.execute(
      `UPDATE members
       SET branch_id = $1, full_name = $2, phone = $3, email = $4,
           date_of_birth = $5, address = $6, medical_conditions = $7, allergies = $8,
           emergency_contact_name = $9, emergency_contact_phone = $10,
           member_tier = $11, annual_enrolled_on = $12, annual_expires_on = $13,
           notes = $14
       WHERE id = $15`,
      [
        targetBranch,
        fullName.slice(0, 180),
        contact.phone,
        contact.email,
        dob,
        (input.address !== undefined ? input.address : existing.address).trim().slice(0, 260),
        (input.medicalConditions !== undefined ? input.medicalConditions : existing.medicalConditions).trim().slice(0, 300),
        (input.allergies !== undefined ? input.allergies : existing.allergies).trim().slice(0, 240),
        (input.emergencyContactName !== undefined ? input.emergencyContactName : existing.emergencyContactName).trim().slice(0, 160),
        emPhone.slice(0, 40),
        input.memberTier !== undefined ? parseMemberTier(input.memberTier) : existing.memberTier,
        annualEnrolled,
        annualExpires,
        input.notes.trim().slice(0, 500),
        input.memberId,
      ]
    );

    const updated = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, input.now);
    if (!updated) throw new UserError("Member updated but could not be loaded.");
    return updated;
  }

  async renewMember(input: {
    memberId: number;
    allowedBranchId: number | null;
    planType: PlanType;
    consumableSessions?: number | null;
    recordedBy: number;
    now?: Date;
  }): Promise<{ member: MemberSnapshot; newExpiry: string }> {
    const now = input.now ?? new Date();
    const { dateStr, dateTimeStr } = manilaTodayParts(now);
    const existing = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, now);
    if (!existing) throw new UserError("Member not found in your accessible branch.");

    const lastCycle = await this.db.query<{ is_renewal: number; recorded_at: string }>(
      "SELECT is_renewal, recorded_at FROM membership_cycles WHERE member_id = $1 ORDER BY id DESC LIMIT 1",
      [input.memberId]
    );
    if (lastCycle[0] && Number(lastCycle[0].is_renewal) === 1) {
      const recordedMs = Date.parse(lastCycle[0].recorded_at.replace(" ", "T") + "+08:00");
      const nowMs = Date.parse(dateTimeStr.replace(" ", "T") + "+08:00");
      if (!Number.isNaN(recordedMs) && nowMs - recordedMs < RENEW_COOLDOWN_MS) {
        throw new UserError("This membership was just renewed. Refresh before renewing again.", 409);
      }
    }

    const planType = parsePlanType(input.planType);
    const effectiveStart = existing.expiresOn > dateStr ? existing.expiresOn : dateStr;
    const newExpiry = computeExpiry(effectiveStart, planType);
    const sessionsTotal =
      planType === "consumable"
        ? Math.max(1, Math.min(365, Number(input.consumableSessions || 10)))
        : null;

    await this.db.execute(
      `INSERT INTO membership_cycles (member_id, plan_type, starts_on, expires_on, sessions_total, sessions_remaining, is_renewal, recorded_by, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8)`,
      [input.memberId, planType, effectiveStart, newExpiry, sessionsTotal, sessionsTotal, input.recordedBy, dateTimeStr]
    );

    const refreshed = await this.findMemberSnapshot(input.memberId, input.allowedBranchId, now);
    if (!refreshed) throw new UserError("Member renewed but could not be loaded.");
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
    if (!needle) throw new UserError("Enter a member code or name to check in.");
    if (needle.length > 120) throw new UserError("That search is too long.");

    const params: Array<string | number> = [needle.toUpperCase(), needle];
    const branchFilter = input.allowedBranchId !== null ? "AND branch_id = $3" : "";
    if (input.allowedBranchId !== null) params.push(input.allowedBranchId);

    const exact = await this.db.query<{ id: number }>(
      `SELECT id FROM members
       WHERE (UPPER(member_code) = $1 OR CAST(id AS TEXT) = $2) ${branchFilter}
       ORDER BY id ASC LIMIT 1`,
      params
    );

    let memberId: number;
    if (exact[0]) {
      memberId = Number(exact[0].id);
    } else {
      const escaped = needle.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
      const nameParams: Array<string | number> = [`%${escaped}%`];
      const nameBranch = input.allowedBranchId !== null ? "AND branch_id = $2" : "";
      if (input.allowedBranchId !== null) nameParams.push(input.allowedBranchId);
      const byName = await this.db.query<{ id: number; member_code: string; full_name: string }>(
        `SELECT id, member_code, full_name FROM members
         WHERE LOWER(full_name) LIKE $1 ESCAPE '\\' ${nameBranch}
         ORDER BY full_name ASC LIMIT 4`,
        nameParams
      );
      if (byName.length === 0) {
        throw new UserError(`No member found for "${needle}" in this branch.`, 404);
      }
      if (byName.length > 1) {
        const options = byName.map((r) => `${r.full_name} (${r.member_code})`).join(", ");
        throw new UserError(`More than one member matches. Use the member code: ${options}.`, 409);
      }
      memberId = Number(byName[0].id);
    }

    return this.recordAttendance(memberId, input.allowedBranchId, input.recordedBy, input.now);
  }

  async recordAttendance(
    memberId: number,
    allowedBranchId: number | null,
    recordedBy: number | null,
    nowInput?: Date
  ): Promise<{ duplicate: boolean; member: MemberSnapshot }> {
    const now = nowInput ?? new Date();
    const { dateStr, dateTimeStr, hour } = manilaTodayParts(now);

    const before = await this.findMemberSnapshot(memberId, allowedBranchId, now);
    if (!before) throw new UserError("Member not found in your accessible branch.", 404);

    const recent = await this.db.query<{ checked_in_at: string }>(
      "SELECT checked_in_at FROM attendance_logs WHERE member_id = $1 ORDER BY checked_in_at DESC LIMIT 1",
      [memberId]
    );

    if (recent[0]?.checked_in_at) {
      const prevMs = Date.parse(recent[0].checked_in_at.replace(" ", "T") + "+08:00");
      const nowMs = Date.parse(dateTimeStr.replace(" ", "T") + "+08:00");
      if (!Number.isNaN(prevMs) && !Number.isNaN(nowMs) && Math.abs(nowMs - prevMs) < 600_000) {
        return { duplicate: true, member: before };
      }
    }

    await this.db.execute(
      `INSERT INTO attendance_logs (member_id, branch_id, checked_in_at, checked_out_at, checkin_date, checkin_hour, recorded_by)
       VALUES ($1, $2, $3, '', $4, $5, $6)`,
      [memberId, before.branchId, dateTimeStr, dateStr, hour, recordedBy]
    );

    if (before.planType === "consumable" && before.sessionsRemaining !== null && before.sessionsRemaining > 0) {
      await this.db.execute(
        `UPDATE membership_cycles
         SET sessions_remaining = CASE WHEN sessions_remaining > 0 THEN sessions_remaining - 1 ELSE 0 END
         WHERE id = (
           SELECT id FROM membership_cycles WHERE member_id = $1 ORDER BY expires_on DESC, id DESC LIMIT 1
         )`,
        [memberId]
      );
    }

    const snapshot = await this.findMemberSnapshot(memberId, allowedBranchId, now);
    if (!snapshot) throw new UserError("Member lookup failed.");
    return { duplicate: false, member: snapshot };
  }

  async recordCheckout(
    attendanceId: number,
    allowedBranchId: number | null,
    nowInput?: Date
  ): Promise<{ id: number; checkedOutAt: string }> {
    const rows = await this.db.query<{ id: number; branch_id: number; checked_out_at: string }>(
      "SELECT id, branch_id, checked_out_at FROM attendance_logs WHERE id = $1",
      [attendanceId]
    );
    const row = rows[0];
    if (!row || (allowedBranchId !== null && Number(row.branch_id) !== allowedBranchId)) {
      throw new UserError("Attendance record not found in your accessible branch.", 404);
    }
    if (row.checked_out_at) {
      return { id: Number(row.id), checkedOutAt: row.checked_out_at };
    }
    const { dateTimeStr } = manilaTodayParts(nowInput ?? new Date());
    await this.db.execute("UPDATE attendance_logs SET checked_out_at = $1 WHERE id = $2", [dateTimeStr, attendanceId]);
    return { id: Number(row.id), checkedOutAt: dateTimeStr };
  }

  async kioskCheckin(
    identifier: string,
    pin: string,
    kioskBranchId: number,
    now?: Date
  ): Promise<{ firstName: string; duplicate: boolean; state: MemberSnapshot["state"]; daysRemaining: number } | null> {
    const found = await this.authenticateMember(identifier, pin);
    if (!found) return null;
    const result = await this.recordAttendance(found.id, kioskBranchId, null, now).catch((err) => {
      if (err instanceof UserError && err.status === 404) return null;
      throw err;
    });
    if (!result) return null;
    const firstName = result.member.fullName.trim().split(/\s+/)[0] ?? "";
    return {
      firstName,
      duplicate: result.duplicate,
      state: result.member.state,
      daysRemaining: result.member.daysRemaining,
    };
  }

  async getKioskVersion(): Promise<number> {
    const rows = await this.db.query<{ setting_value: string }>(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'kiosk_version'"
    );
    return Number(rows[0]?.setting_value ?? 1) || 1;
  }

  async bumpKioskVersion(): Promise<number> {
    const next = (await this.getKioskVersion()) + 1;
    await this.db.execute(
      `INSERT INTO app_settings (setting_key, setting_value) VALUES ('kiosk_version', $1)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = $1`,
      [String(next)]
    );
    return next;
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
      member_tier: string;
      plan_type: string;
      branch_id: number;
      branch_name: string;
      checked_in_at: string;
      checked_out_at: string;
    }>(
      `SELECT a.id, a.member_id, m.member_code, m.full_name, m.member_tier,
              COALESCE((SELECT mc.plan_type FROM membership_cycles mc WHERE mc.member_id = m.id ORDER BY mc.expires_on DESC, mc.id DESC LIMIT 1), 'monthly') AS plan_type,
              a.branch_id, b.name AS branch_name, a.checked_in_at, a.checked_out_at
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
          needAttention: members.filter((m) => m.state !== "active" || m.isInactive30Days).length,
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
        checkedOutAt: r.checked_out_at ?? "",
        planType: parsePlanType(r.plan_type),
        memberTier: parseMemberTier(r.member_tier),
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
    if (!member) throw new UserError("Member not found.");
    if (!member.email) throw new UserError("This member has no email address on file.");

    const templates = await this.listTemplates();
    const tpl = templates.find((t) => t.triggerType === triggerType);
    if (!tpl) throw new UserError("Template not found.");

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

    const gymName = process.env.GYM_NAME || "TOHLDA Fitness Gym";
    const subject = renderTemplateString(subjectTpl, member, gymName).replace(/[\r\n]+/g, " ").slice(0, 190);
    const body = renderTemplateString(bodyTpl, member, gymName);
    const { dateTimeStr } = manilaTodayParts(now);

    const claimed = await this.db.query<{ id: number }>(
      `INSERT INTO notification_dispatches
        (member_id, trigger_type, anchor_date, recipient, subject, rendered_message, delivery_status, provider_note, dispatched_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', '', $7)
       ON CONFLICT (member_id, trigger_type, anchor_date) DO NOTHING
       RETURNING id`,
      [member.id, triggerType, anchorDate, member.email, subject, body, dateTimeStr]
    );
    if (claimed.length === 0) return "duplicate";

    const delivery = await sendFreeResendEmail(member.email, subject, body);
    await this.db.execute(
      "UPDATE notification_dispatches SET delivery_status = $1, provider_note = $2 WHERE id = $3",
      [delivery.status, delivery.note.slice(0, 255), claimed[0].id]
    );

    return "dispatched";
  }

  async exportMembersCsv(branchId: number | null, now: Date = new Date()): Promise<string> {
    const snapshots = await this.listMemberSnapshots(branchId, now);
    const headers = [
      "Member Code",
      "Full Name",
      "Branch",
      "Tier",
      "Package",
      "Status",
      "Days Remaining",
      "Sessions Left",
      "Phone",
      "Email",
      "Date of Birth",
      "Age",
      "Address",
      "Medical Conditions",
      "Allergies",
      "Emergency Contact",
      "Emergency Phone",
      "Annual Enrolled",
      "Annual Validity",
      "Waiver Accepted",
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
      memberTierLabel(m.memberTier),
      planLabel(m.planType),
      m.state,
      m.daysRemaining,
      m.sessionsRemaining ?? "",
      m.phone,
      m.email,
      m.dateOfBirth,
      m.age ?? "",
      m.address,
      m.medicalConditions,
      m.allergies,
      m.emergencyContactName,
      m.emergencyContactPhone,
      m.annualEnrolledOn,
      m.annualExpiresOn,
      m.waiverAcceptedAt,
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
      checked_out_at: string;
      branch_name: string;
      member_code: string;
      full_name: string;
      member_tier: string;
      plan_type: string;
    }>(
      `SELECT a.checked_in_at, a.checked_out_at, b.name AS branch_name, m.member_code, m.full_name, m.member_tier,
              COALESCE((SELECT mc.plan_type FROM membership_cycles mc WHERE mc.member_id = m.id ORDER BY mc.expires_on DESC, mc.id DESC LIMIT 1), 'monthly') AS plan_type
       FROM attendance_logs a
       INNER JOIN branches b ON b.id = a.branch_id
       INNER JOIN members m ON m.id = a.member_id
       ${whereClause}
       ORDER BY a.checked_in_at DESC
       LIMIT 2000`,
      params
    );

    return toCsv(
      ["Time In", "Time Out", "Branch", "Member Code", "Complete Name", "Status", "Package"],
      rows.map((r) => [
        r.checked_in_at,
        r.checked_out_at || "",
        r.branch_name,
        r.member_code,
        r.full_name,
        memberTierLabel(parseMemberTier(r.member_tier)),
        planLabel(parsePlanType(r.plan_type)),
      ])
    );
  }

  async exportFullBackupJson(): Promise<Record<string, unknown>> {
    const { dateTimeStr } = manilaTodayParts();
    const [branches, users, members, cycles, attendance, templates, dispatches] = await Promise.all([
      this.db.query("SELECT * FROM branches ORDER BY id ASC"),
      this.db.query("SELECT id, email, full_name, role, branch_id, is_active, created_at FROM users ORDER BY id ASC"),
      this.db.query(
        `SELECT id, branch_id, member_code, full_name, phone, email, date_of_birth, address,
                medical_conditions, allergies, emergency_contact_name, emergency_contact_phone,
                waiver_accepted_at, member_tier, annual_enrolled_on, annual_expires_on,
                joined_on, notes, created_at
         FROM members ORDER BY id ASC`
      ),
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
      signal: AbortSignal.timeout(8000),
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
