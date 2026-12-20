export type PlanType = "monthly" | "quarterly" | "semiannual" | "annual" | "consumable";

export type MemberTier = "member" | "non_member";

export type MembershipState =
  | "active"
  | "expiring_7d"
  | "expiring_3d"
  | "expires_today"
  | "expired";

export type TriggerType =
  | "expiry_7d"
  | "expiry_3d"
  | "expiry_0d"
  | "inactive_30d";

export type UserRole = "admin" | "staff";

export const PLAN_OPTIONS: Array<{ value: PlanType; label: string }> = [
  { value: "monthly", label: "1 Month" },
  { value: "quarterly", label: "3 Months" },
  { value: "semiannual", label: "6 Months" },
  { value: "annual", label: "Annual VIP" },
  { value: "consumable", label: "Consumable" },
];

export const TOHLDA_WAIVER_TEXT =
  "Waiver & Release: Physical exercise carries risk of injury. I voluntarily participate at my own risk and release TOHLDA Fitness Gym, its officers, employees, and management from liability for injuries or property loss. All membership fees, PT sessions, and packages are non-transferable and non-refundable. Membership Freeze (up to 1 month) applies only to annual members on 3- or 6-month plans with medical or official documentation. I also consent to TOHLDA Fitness Gym storing my registration details and photo for membership management (RA 10173).";

export function parsePlanType(raw: unknown): PlanType {
  switch (String(raw ?? "").toLowerCase()) {
    case "quarterly":
      return "quarterly";
    case "semiannual":
      return "semiannual";
    case "annual":
      return "annual";
    case "consumable":
      return "consumable";
    default:
      return "monthly";
  }
}

export function planLabel(planType: PlanType): string {
  switch (planType) {
    case "monthly":
      return "1 Month";
    case "quarterly":
      return "3 Months";
    case "semiannual":
      return "6 Months";
    case "annual":
      return "Annual VIP";
    case "consumable":
      return "Consumable";
  }
}

export function parseMemberTier(raw: unknown): MemberTier {
  return String(raw ?? "").toLowerCase() === "non_member" ? "non_member" : "member";
}

export function memberTierLabel(tier: MemberTier): string {
  return tier === "non_member" ? "Non-Member" : "Member";
}

export interface Branch {
  id: number;
  slug: string;
  name: string;
  address: string;
}

export interface SessionUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  branchId: number | null;
  branchName: string | null;
  sessionVersion?: number;
}

export interface StaffAccount {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  branchId: number | null;
  branchName: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface MemberRow {
  id: number;
  branch_id: number;
  branch_name: string;
  member_code: string;
  full_name: string;
  phone: string;
  email: string;
  date_of_birth?: string;
  address?: string;
  medical_conditions?: string;
  allergies?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  waiver_accepted_at?: string;
  member_tier?: string;
  annual_enrolled_on?: string;
  annual_expires_on?: string;
  joined_on: string;
  notes: string;
  plan_type: string;
  starts_on: string;
  expires_on: string;
  sessions_total?: number | null;
  sessions_remaining?: number | null;
  cycle_count: number;
  renewal_count: number;
  last_checkin_at: string | null;
  total_checkins: number;
}

export interface MemberSnapshot {
  id: number;
  branchId: number;
  branchName: string;
  memberCode: string;
  fullName: string;
  initials: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  age: number | null;
  address: string;
  medicalConditions: string;
  allergies: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  waiverAcceptedAt: string;
  memberTier: MemberTier;
  annualEnrolledOn: string;
  annualExpiresOn: string;
  joinedOn: string;
  notes: string;
  planType: PlanType;
  startsOn: string;
  expiresOn: string;
  sessionsTotal: number | null;
  sessionsRemaining: number | null;
  cycleCount: number;
  renewalCount: number;
  lastCheckinAt: string | null;
  totalCheckins: number;
  daysRemaining: number;
  state: MembershipState;
  daysSinceActivity: number;
  isInactive30Days: boolean;
  isReturning: boolean;
  activityAnchorDate: string;
}

export interface MessageTemplate {
  triggerType: TriggerType;
  label: string;
  subject: string;
  bodyTemplate: string;
  isEnabled: boolean;
  updatedAt: string;
}

export interface DispatchLog {
  id: number;
  memberId: number;
  branchId: number;
  branchName: string;
  memberCode: string;
  fullName: string;
  triggerType: TriggerType;
  anchorDate: string;
  recipient: string;
  subject: string;
  renderedMessage: string;
  deliveryStatus: string;
  providerNote: string;
  dispatchedAt: string;
}

export interface TemplateDefault {
  triggerType: TriggerType;
  label: string;
  subject: string;
  bodyTemplate: string;
}

export const DEFAULT_TEMPLATES: TemplateDefault[] = [
  {
    triggerType: "expiry_7d",
    label: "7 days before expiration",
    subject: "7 days left on your {{GymName}} membership",
    bodyTemplate:
      "Hi {{Name}}! Friendly reminder from {{GymName}} ({{BranchName}}): mag-e-expire na ang iyong {{PlanType}} membership sa {{ExpiryDate}} (7 days left). Dumaan lang sa front desk anytime para tuloy-tuloy ang workout mo!",
  },
  {
    triggerType: "expiry_3d",
    label: "3 days before expiration",
    subject: "3 days left before your {{GymName}} membership expires",
    bodyTemplate:
      "Hi {{Name}}! 3 days na lang bago mag-expire ang iyong {{PlanType}} membership sa {{GymName}} ({{BranchName}}) sa {{ExpiryDate}}. Mag-renew nang maaga para walang putol ang fitness streak mo!",
  },
  {
    triggerType: "expiry_0d",
    label: "Actual expiration date",
    subject: "Your {{GymName}} membership expires today",
    bodyTemplate:
      "Hi {{Name}}, ngayong araw ({{ExpiryDate}}) ang expiration ng iyong {{PlanType}} membership sa {{GymName}} ({{BranchName}}). Bumisita lang sa front desk para mag-renew. See you sa gym!",
  },
  {
    triggerType: "inactive_30d",
    label: "30-day inactive friendly reminder",
    subject: "We miss seeing you at {{GymName}}",
    bodyTemplate:
      "Hi {{Name}}! Napansin naming {{DaysSinceVisit}} days ka nang hindi nakakapag-workout sa {{GymName}} ({{BranchName}}). Nandito lang ang team para tulungan kang bumalik sa fitness journey mo. Tara, workout tayo this week!",
  },
];

export function manilaTodayParts(now: Date = new Date()): {
  dateStr: string;
  dateTimeStr: string;
  hour: number;
} {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(now)) {
    map[part.type] = part.value;
  }
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const hour = Number.parseInt(map.hour ?? "0", 10);
  const dateTimeStr = `${dateStr} ${map.hour}:${map.minute}:${map.second}`;
  return { dateStr, dateTimeStr, hour };
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function addMonths(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const totalMonths = m - 1 + months;
  const targetYear = y + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const dt = new Date(Date.UTC(targetYear, targetMonth, d));
  if (dt.getUTCMonth() !== targetMonth) {
    return new Date(Date.UTC(targetYear, targetMonth + 1, 0)).toISOString().slice(0, 10);
  }
  return dt.toISOString().slice(0, 10);
}

export function computeExpiry(startsOn: string, planType: PlanType): string {
  switch (planType) {
    case "monthly":
      return addMonths(startsOn, 1);
    case "quarterly":
      return addMonths(startsOn, 3);
    case "semiannual":
      return addMonths(startsOn, 6);
    case "annual":
      return addMonths(startsOn, 12);
    case "consumable":
      return addMonths(startsOn, 3);
  }
}

export function computeAge(dateOfBirth: string, todayDateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  const [by, bm, bd] = dateOfBirth.split("-").map(Number);
  const [ty, tm, td] = todayDateStr.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function diffDays(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split("-").map(Number);
  const [ty, tm, td] = toDate.split("-").map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86400000);
}

export function membershipStateFromDays(daysRemaining: number): MembershipState {
  if (daysRemaining < 0) return "expired";
  if (daysRemaining === 0) return "expires_today";
  if (daysRemaining <= 3) return "expiring_3d";
  if (daysRemaining <= 7) return "expiring_7d";
  return "active";
}

export function isCurrentlyValid(state: MembershipState): boolean {
  return state !== "expired";
}

export function isDueForRenewal(state: MembershipState): boolean {
  return state !== "active";
}

export function stateLabel(state: MembershipState): string {
  switch (state) {
    case "active":
      return "Active";
    case "expiring_7d":
      return "Expiring (7d)";
    case "expiring_3d":
      return "Expiring (3d)";
    case "expires_today":
      return "Expires today";
    case "expired":
      return "Expired";
  }
}

export function stateTone(state: MembershipState): string {
  switch (state) {
    case "active":
      return "ok";
    case "expiring_7d":
      return "warn";
    case "expiring_3d":
      return "urgent";
    case "expires_today":
      return "urgent";
    case "expired":
      return "danger";
  }
}

export function computeInitials(fullName: string): string {
  const suffixes = new Set(["Jr", "Sr", "II", "III", "IV"]);
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !suffixes.has(w.replace(/\.$/, "")));
  if (parts.length === 0) return "TG";
  const first = Array.from(parts[0])[0]?.toUpperCase() ?? "T";
  if (parts.length === 1) return first;
  const last = Array.from(parts[parts.length - 1])[0]?.toUpperCase() ?? "";
  return first + last;
}

export function toMemberSnapshot(row: MemberRow, todayDateStr: string): MemberSnapshot {
  const expiresOn = row.expires_on || todayDateStr;
  const startsOn = row.starts_on || todayDateStr;
  const joinedOn = row.joined_on || startsOn;
  const daysRemaining = diffDays(todayDateStr, expiresOn);
  const planType = parsePlanType(row.plan_type);
  const sessionsTotal =
    row.sessions_total !== undefined && row.sessions_total !== null ? Number(row.sessions_total) : null;
  const sessionsRemaining =
    row.sessions_remaining !== undefined && row.sessions_remaining !== null ? Number(row.sessions_remaining) : null;

  const baseState = membershipStateFromDays(daysRemaining);
  const state: MembershipState =
    planType === "consumable" && sessionsRemaining !== null && sessionsRemaining <= 0
      ? "expired"
      : baseState;

  const lastCheckinAt = row.last_checkin_at ? String(row.last_checkin_at) : null;
  const anchorDate = lastCheckinAt ? lastCheckinAt.slice(0, 10) : joinedOn;
  const daysSinceActivity = Math.max(0, diffDays(anchorDate, todayDateStr));
  const cycleCount = Math.max(1, Number(row.cycle_count || 1));
  const renewalCount = Math.max(0, Number(row.renewal_count || 0));
  const dateOfBirth = String(row.date_of_birth || "");

  return {
    id: Number(row.id),
    branchId: Number(row.branch_id),
    branchName: String(row.branch_name || "Main Branch"),
    memberCode: String(row.member_code),
    fullName: String(row.full_name),
    initials: computeInitials(String(row.full_name)),
    phone: String(row.phone || ""),
    email: String(row.email || ""),
    dateOfBirth,
    age: computeAge(dateOfBirth, todayDateStr),
    address: String(row.address || ""),
    medicalConditions: String(row.medical_conditions || ""),
    allergies: String(row.allergies || ""),
    emergencyContactName: String(row.emergency_contact_name || ""),
    emergencyContactPhone: String(row.emergency_contact_phone || ""),
    waiverAcceptedAt: String(row.waiver_accepted_at || ""),
    memberTier: parseMemberTier(row.member_tier),
    annualEnrolledOn: String(row.annual_enrolled_on || ""),
    annualExpiresOn: String(row.annual_expires_on || ""),
    joinedOn,
    notes: String(row.notes || ""),
    planType,
    startsOn,
    expiresOn,
    sessionsTotal,
    sessionsRemaining,
    cycleCount,
    renewalCount,
    lastCheckinAt,
    totalCheckins: Number(row.total_checkins || 0),
    daysRemaining,
    state,
    daysSinceActivity,
    isInactive30Days: daysSinceActivity >= 30,
    isReturning: cycleCount > 1 || renewalCount > 0,
    activityAnchorDate: anchorDate,
  };
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return "Never";
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function formatDaysBadge(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const over = Math.abs(daysRemaining);
    return over === 1 ? "Expired 1d ago" : `Expired ${over}d ago`;
  }
  if (daysRemaining === 0) return "Expires today";
  return daysRemaining === 1 ? "1 day left" : `${daysRemaining} days left`;
}

export function plural(count: number, singular: string, pluralWord?: string): string {
  const word = count === 1 ? singular : (pluralWord ?? `${singular}s`);
  return `${count.toLocaleString("en-US")} ${word}`;
}

export function renderTemplateString(template: string, member: MemberSnapshot, gymName: string): string {
  const replacements: Record<string, string> = {
    "{{Name}}": member.fullName,
    "{{GymName}}": gymName,
    "{{BranchName}}": member.branchName,
    "{{PlanType}}": planLabel(member.planType),
    "{{ExpiryDate}}": formatShortDate(member.expiresOn),
    "{{DaysLeft}}": String(Math.max(0, member.daysRemaining)),
    "{{DaysSinceVisit}}": String(member.daysSinceActivity),
    "{{MemberCode}}": member.memberCode,
  };
  let output = template;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output;
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escapeCell = (val: string | number | null | undefined): string => {
    let str = val == null ? "" : String(val);
    if (typeof val === "string" && /^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
