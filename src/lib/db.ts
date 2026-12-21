import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { hashPassword } from "./auth.ts";
import { isDemoMode, isProduction, validatePassword } from "./config.ts";
import {
  DEFAULT_TEMPLATES,
  addDays,
  computeExpiry,
  manilaTodayParts,
} from "./domain.ts";

export type SqlPrimitive = string | number | boolean | null;

export interface DbAdapter {
  readonly dialect: "postgres" | "sqlite";
  query<T = Record<string, unknown>>(sql: string, params?: SqlPrimitive[]): Promise<T[]>;
  execute(sql: string, params?: SqlPrimitive[]): Promise<void>;
}

const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS branches (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(240) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role VARCHAR(24) NOT NULL CHECK (role IN ('admin', 'staff')),
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  session_version INTEGER NOT NULL DEFAULT 1,
  created_at VARCHAR(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  member_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(180) NOT NULL,
  phone VARCHAR(40) NOT NULL DEFAULT '',
  email VARCHAR(190) NOT NULL DEFAULT '',
  date_of_birth VARCHAR(10) NOT NULL DEFAULT '',
  address VARCHAR(260) NOT NULL DEFAULT '',
  medical_conditions VARCHAR(300) NOT NULL DEFAULT '',
  allergies VARCHAR(240) NOT NULL DEFAULT '',
  emergency_contact_name VARCHAR(160) NOT NULL DEFAULT '',
  emergency_contact_phone VARCHAR(40) NOT NULL DEFAULT '',
  waiver_accepted_at VARCHAR(32) NOT NULL DEFAULT '',
  member_tier VARCHAR(16) NOT NULL DEFAULT 'member' CHECK (member_tier IN ('member', 'non_member')),
  annual_enrolled_on VARCHAR(10) NOT NULL DEFAULT '',
  annual_expires_on VARCHAR(10) NOT NULL DEFAULT '',
  joined_on VARCHAR(10) NOT NULL,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  pin_hash TEXT NOT NULL DEFAULT '',
  photo TEXT NOT NULL DEFAULT '',
  created_at VARCHAR(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS signup_requests (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  full_name VARCHAR(180) NOT NULL,
  phone VARCHAR(40) NOT NULL DEFAULT '',
  email VARCHAR(190) NOT NULL DEFAULT '',
  date_of_birth VARCHAR(10) NOT NULL DEFAULT '',
  address VARCHAR(260) NOT NULL DEFAULT '',
  medical_conditions VARCHAR(300) NOT NULL DEFAULT '',
  allergies VARCHAR(240) NOT NULL DEFAULT '',
  emergency_contact_name VARCHAR(160) NOT NULL DEFAULT '',
  emergency_contact_phone VARCHAR(40) NOT NULL DEFAULT '',
  plan_interest VARCHAR(16) NOT NULL DEFAULT 'monthly',
  note VARCHAR(300) NOT NULL DEFAULT '',
  photo TEXT NOT NULL DEFAULT '',
  consent_at VARCHAR(32) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'approved', 'declined')),
  handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handled_at VARCHAR(32) NOT NULL DEFAULT '',
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  decline_reason VARCHAR(300) NOT NULL DEFAULT '',
  created_at VARCHAR(32) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_signups_branch_status ON signup_requests(branch_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS membership_cycles (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  plan_type VARCHAR(16) NOT NULL CHECK (plan_type IN ('monthly', 'quarterly', 'semiannual', 'annual', 'consumable')),
  starts_on VARCHAR(10) NOT NULL,
  expires_on VARCHAR(10) NOT NULL,
  sessions_total INTEGER,
  sessions_remaining INTEGER,
  is_renewal INTEGER NOT NULL DEFAULT 0,
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recorded_at VARCHAR(32) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cycles_member_expires ON membership_cycles(member_id, expires_on DESC);

CREATE TABLE IF NOT EXISTS attendance_logs (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  checked_in_at VARCHAR(32) NOT NULL,
  checked_out_at VARCHAR(32) NOT NULL DEFAULT '',
  checkin_date VARCHAR(10) NOT NULL,
  checkin_hour INTEGER NOT NULL,
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_attendance_branch_date ON attendance_logs(branch_id, checkin_date);
CREATE INDEX IF NOT EXISTS idx_attendance_member ON attendance_logs(member_id, checked_in_at DESC);

CREATE TABLE IF NOT EXISTS message_templates (
  trigger_type VARCHAR(32) PRIMARY KEY,
  label VARCHAR(120) NOT NULL,
  subject VARCHAR(190) NOT NULL,
  body_template TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at VARCHAR(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_dispatches (
  id SERIAL PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  trigger_type VARCHAR(32) NOT NULL,
  anchor_date VARCHAR(32) NOT NULL,
  recipient VARCHAR(190) NOT NULL,
  subject VARCHAR(190) NOT NULL,
  rendered_message TEXT NOT NULL,
  delivery_status VARCHAR(32) NOT NULL,
  provider_note VARCHAR(255) NOT NULL DEFAULT '',
  dispatched_at VARCHAR(32) NOT NULL,
  UNIQUE(member_id, trigger_type, anchor_date)
);

CREATE INDEX IF NOT EXISTS idx_dispatches_at ON notification_dispatches(dispatched_at DESC);
CREATE INDEX IF NOT EXISTS idx_members_branch ON members(branch_id);
CREATE INDEX IF NOT EXISTS idx_users_branch ON users(branch_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  throttle_key VARCHAR(190) PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_started_ms BIGINT NOT NULL,
  locked_until_ms BIGINT NOT NULL DEFAULT 0
);
`;

const SQLITE_SCHEMA = POSTGRES_SCHEMA.replaceAll("SERIAL PRIMARY KEY", "INTEGER PRIMARY KEY AUTOINCREMENT");

function pgUrl(): string | null {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  return url.trim().length > 0 ? url.trim() : null;
}

function isTransientPgError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket|Connection terminated|57P01|57P03|08006|08001|timeout/i.test(
    msg
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [250, 600];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === delays.length || !isTransientPgError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
  throw lastErr;
}

function createPostgresAdapter(connectionString: string): DbAdapter {
  const client = neon(connectionString);
  return {
    dialect: "postgres",
    async query<T = Record<string, unknown>>(sql: string, params: SqlPrimitive[] = []): Promise<T[]> {
      const rows = await withTransientRetry(() => client.query(sql, params));
      return rows as T[];
    },
    async execute(sql: string, params: SqlPrimitive[] = []): Promise<void> {
      await withTransientRetry(() => client.query(sql, params));
    },
  };
}

async function createSqliteAdapter(filePath: string): Promise<DbAdapter> {
  const { DatabaseSync } = await import("node:sqlite");
  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  const prepareArgs = (sql: string, params: SqlPrimitive[]) => {
    const normalized: Array<string | number | null> = params.map((p) =>
      typeof p === "boolean" ? (p ? 1 : 0) : p
    );
    const ordered: Array<string | number | null> = [];
    const rewritten = sql.replace(/\$(\d+)/g, (_match, idx: string) => {
      ordered.push(normalized[Number(idx) - 1] ?? null);
      return "?";
    });
    return { rewritten, ordered };
  };

  return {
    dialect: "sqlite",
    async query<T = Record<string, unknown>>(sql: string, params: SqlPrimitive[] = []): Promise<T[]> {
      const { rewritten, ordered } = prepareArgs(sql, params);
      const stmt = db.prepare(rewritten);
      return stmt.all(...ordered) as T[];
    },
    async execute(sql: string, params: SqlPrimitive[] = []): Promise<void> {
      if (params.length === 0 && sql.includes(";")) {
        db.exec(sql);
        return;
      }
      const { rewritten, ordered } = prepareArgs(sql, params);
      const stmt = db.prepare(rewritten);
      stmt.run(...ordered);
    },
  };
}

async function bootstrapProduction(adapter: DbAdapter): Promise<void> {
  const branchRows = await adapter.query<{ count: number | string }>("SELECT COUNT(*) AS count FROM branches");
  if (Number(branchRows[0]?.count ?? 0) === 0) {
    await adapter.execute(
      "INSERT INTO branches (slug, name, address) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING",
      ["branch-1", "Tohlda Fitness Gym Novaliches", "Novaliches"]
    );
    await adapter.execute(
      "INSERT INTO branches (slug, name, address) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING",
      ["branch-2", "Tohlda Fitness Gym Bagumbong", "Bagumbong"]
    );
  }

  const userRows = await adapter.query<{ count: number | string }>("SELECT COUNT(*) AS count FROM users");
  if (Number(userRows[0]?.count ?? 0) > 0) return;

  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
  if (!email || !password) {
    console.warn(
      "No staff accounts exist. Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD to create the first admin."
    );
    return;
  }
  validatePassword(password, email);
  const { dateTimeStr } = manilaTodayParts();
  await adapter.execute(
    `INSERT INTO users (email, password_hash, full_name, role, branch_id, is_active, created_at)
     VALUES ($1, $2, $3, 'admin', NULL, 1, $4)
     ON CONFLICT (email) DO NOTHING`,
    [email, hashPassword(password), "Administrator", dateTimeStr]
  );
}

async function initializeSchemaAndSeed(adapter: DbAdapter, demo: boolean): Promise<void> {
  const schema = adapter.dialect === "postgres" ? POSTGRES_SCHEMA : SQLITE_SCHEMA;
  const statements = schema
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const statement of statements) {
    await adapter.execute(statement);
  }

  const columnMigrations: Array<[string, string, string]> = [
    ["members", "pin_hash", "TEXT NOT NULL DEFAULT ''"],
    ["users", "session_version", "INTEGER NOT NULL DEFAULT 1"],
    ["members", "photo", "TEXT NOT NULL DEFAULT ''"],
    ["members", "date_of_birth", "VARCHAR(10) NOT NULL DEFAULT ''"],
    ["members", "address", "VARCHAR(260) NOT NULL DEFAULT ''"],
    ["members", "medical_conditions", "VARCHAR(300) NOT NULL DEFAULT ''"],
    ["members", "allergies", "VARCHAR(240) NOT NULL DEFAULT ''"],
    ["members", "emergency_contact_name", "VARCHAR(160) NOT NULL DEFAULT ''"],
    ["members", "emergency_contact_phone", "VARCHAR(40) NOT NULL DEFAULT ''"],
    ["members", "waiver_accepted_at", "VARCHAR(32) NOT NULL DEFAULT ''"],
    ["members", "member_tier", "VARCHAR(16) NOT NULL DEFAULT 'member'"],
    ["members", "annual_enrolled_on", "VARCHAR(10) NOT NULL DEFAULT ''"],
    ["members", "annual_expires_on", "VARCHAR(10) NOT NULL DEFAULT ''"],
    ["signup_requests", "date_of_birth", "VARCHAR(10) NOT NULL DEFAULT ''"],
    ["signup_requests", "address", "VARCHAR(260) NOT NULL DEFAULT ''"],
    ["signup_requests", "medical_conditions", "VARCHAR(300) NOT NULL DEFAULT ''"],
    ["signup_requests", "allergies", "VARCHAR(240) NOT NULL DEFAULT ''"],
    ["signup_requests", "emergency_contact_name", "VARCHAR(160) NOT NULL DEFAULT ''"],
    ["signup_requests", "emergency_contact_phone", "VARCHAR(40) NOT NULL DEFAULT ''"],
    ["membership_cycles", "sessions_total", "INTEGER"],
    ["membership_cycles", "sessions_remaining", "INTEGER"],
    ["attendance_logs", "checked_out_at", "VARCHAR(32) NOT NULL DEFAULT ''"],
  ];

  for (const [table, col, ddl] of columnMigrations) {
    try {
      await adapter.query(`SELECT ${col} FROM ${table} LIMIT 1`);
    } catch {
      await adapter.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  }

  // Upgrade existing Neon Postgres databases from the original 2-plan CHECK constraint to all 5 TOHLDA packages.
  if (adapter.dialect === "postgres") {
    try {
      await adapter.execute(
        "ALTER TABLE membership_cycles DROP CONSTRAINT IF EXISTS membership_cycles_plan_type_check"
      );
      await adapter.execute(
        "ALTER TABLE membership_cycles ADD CONSTRAINT membership_cycles_plan_type_check CHECK (plan_type IN ('monthly', 'quarterly', 'semiannual', 'annual', 'consumable'))"
      );
    } catch (err) {
      console.warn("Skipping membership_cycles plan_type constraint migration:", err);
    }
  }

  const { dateStr, dateTimeStr } = manilaTodayParts();

  for (const tpl of DEFAULT_TEMPLATES) {
    await adapter.execute(
      `INSERT INTO message_templates (trigger_type, label, subject, body_template, is_enabled, updated_at)
       VALUES ($1, $2, $3, $4, 1, $5)
       ON CONFLICT (trigger_type) DO NOTHING`,
      [tpl.triggerType, tpl.label, tpl.subject, tpl.bodyTemplate, dateTimeStr]
    );
  }

  if (!demo) {
    await bootstrapProduction(adapter);
    return;
  }

  const branchRows = await adapter.query<{ count: number | string }>("SELECT COUNT(*) AS count FROM branches");
  if (Number(branchRows[0]?.count ?? 0) > 0) {
    return;
  }

  const [b1] = await adapter.query<{ id: number }>(
    "INSERT INTO branches (slug, name, address) VALUES ($1, $2, $3) RETURNING id",
    ["branch-1", "Tohlda Fitness Gym Novaliches", "Novaliches"]
  );
  const [b2] = await adapter.query<{ id: number }>(
    "INSERT INTO branches (slug, name, address) VALUES ($1, $2, $3) RETURNING id",
    ["branch-2", "Tohlda Fitness Gym Bagumbong", "Bagumbong"]
  );

  const [admin] = await adapter.query<{ id: number }>(
    `INSERT INTO users (email, password_hash, full_name, role, branch_id, is_active, created_at)
     VALUES ($1, $2, $3, 'admin', NULL, 1, $4) RETURNING id`,
    ["admin@tohlda.ph", hashPassword("tohlda-admin"), "Michael Albert (Admin)", dateTimeStr]
  );
  await adapter.execute(
    `INSERT INTO users (email, password_hash, full_name, role, branch_id, is_active, created_at)
     VALUES ($1, $2, $3, 'staff', $4, 1, $5)`,
    ["branch1@tohlda.ph", hashPassword("tohlda-staff1"), "Front Desk Branch 1", b1.id, dateTimeStr]
  );
  await adapter.execute(
    `INSERT INTO users (email, password_hash, full_name, role, branch_id, is_active, created_at)
     VALUES ($1, $2, $3, 'staff', $4, 1, $5)`,
    ["branch2@tohlda.ph", hashPassword("tohlda-staff2"), "Front Desk Branch 2", b2.id, dateTimeStr]
  );

  const seedMembers: Array<{
    branchId: number;
    code: string;
    name: string;
    phone: string;
    email: string;
    plan: "monthly" | "annual";
    joinedOffset: number;
    startsOffset: number;
    expiresOffset: number;
    renewed?: boolean;
    notes: string;
    visits: Array<{ dayOffset: number; hour: number; minute: number }>;
  }> = [
    {
      branchId: b1.id,
      code: "TG-1001",
      name: "Marco Villanueva",
      phone: "09171234501",
      email: "marco.villanueva@example.ph",
      plan: "monthly",
      joinedOffset: -23,
      startsOffset: -23,
      expiresOffset: 7,
      notes: "Morning strength block",
      visits: [
        { dayOffset: 0, hour: 7, minute: 20 },
        { dayOffset: -2, hour: 7, minute: 35 },
      ],
    },
    {
      branchId: b1.id,
      code: "TG-1002",
      name: "Patricia Santos",
      phone: "09182345602",
      email: "patricia.santos@example.ph",
      plan: "annual",
      joinedOffset: -362,
      startsOffset: -362,
      expiresOffset: 3,
      notes: "Annual VIP locker #14",
      visits: [
        { dayOffset: 0, hour: 17, minute: 45 },
        { dayOffset: -1, hour: 18, minute: 10 },
      ],
    },
    {
      branchId: b1.id,
      code: "TG-1003",
      name: "Kevin Mendoza",
      phone: "09193456703",
      email: "kevin.mendoza@example.ph",
      plan: "monthly",
      joinedOffset: -30,
      startsOffset: -30,
      expiresOffset: 0,
      notes: "Evening conditioning",
      visits: [{ dayOffset: -3, hour: 19, minute: 5 }],
    },
    {
      branchId: b1.id,
      code: "TG-1004",
      name: "Angela Reyes",
      phone: "09204567804",
      email: "angela.reyes@example.ph",
      plan: "annual",
      joinedOffset: -120,
      startsOffset: -120,
      expiresOffset: 245,
      notes: "Annual member on travel hiatus",
      visits: [{ dayOffset: -34, hour: 18, minute: 15 }],
    },
    {
      branchId: b1.id,
      code: "TG-1005",
      name: "Jerome Bautista",
      phone: "09215678905",
      email: "jerome.bautista@example.ph",
      plan: "monthly",
      joinedOffset: -42,
      startsOffset: -42,
      expiresOffset: -12,
      notes: "Follow up for renewal",
      visits: [{ dayOffset: -15, hour: 17, minute: 20 }],
    },
    {
      branchId: b1.id,
      code: "TG-1006",
      name: "Clarisse Dela Cruz",
      phone: "09226789006",
      email: "clarisse.delacruz@example.ph",
      plan: "monthly",
      joinedOffset: -65,
      startsOffset: -4,
      expiresOffset: 26,
      renewed: true,
      notes: "Returning member",
      visits: [
        { dayOffset: 0, hour: 8, minute: 10 },
        { dayOffset: -1, hour: 8, minute: 25 },
      ],
    },
    {
      branchId: b2.id,
      code: "TG-2001",
      name: "Rafael Tolentino Jr.",
      phone: "09178889907",
      email: "rafael.tolentino@example.ph",
      plan: "annual",
      joinedOffset: 0,
      startsOffset: 0,
      expiresOffset: 365,
      notes: "Signed up at Branch 2",
      visits: [{ dayOffset: 0, hour: 10, minute: 50 }],
    },
    {
      branchId: b2.id,
      code: "TG-2002",
      name: "Bianca Navarro",
      phone: "09175550108",
      email: "bianca.navarro@example.ph",
      plan: "monthly",
      joinedOffset: -27,
      startsOffset: -27,
      expiresOffset: 3,
      notes: "Branch 2 evening class",
      visits: [{ dayOffset: 0, hour: 18, minute: 12 }],
    },
    {
      branchId: b2.id,
      code: "TG-2003",
      name: "Paolo Soriano",
      phone: "09167770209",
      email: "paolo.soriano@example.ph",
      plan: "monthly",
      joinedOffset: -11,
      startsOffset: -11,
      expiresOffset: 19,
      notes: "Hypertrophy program",
      visits: [
        { dayOffset: 0, hour: 18, minute: 40 },
        { dayOffset: -3, hour: 19, minute: 15 },
      ],
    },
    {
      branchId: b2.id,
      code: "TG-2004",
      name: "Camille Aquino",
      phone: "09159990310",
      email: "camille.aquino@example.ph",
      plan: "monthly",
      joinedOffset: -62,
      startsOffset: -62,
      expiresOffset: -32,
      notes: "Expired and inactive over 30 days",
      visits: [{ dayOffset: -38, hour: 16, minute: 40 }],
    },
  ];

  for (const item of seedMembers) {
    const joinedOn = addDays(dateStr, item.joinedOffset);
    const startsOn = addDays(dateStr, item.startsOffset);
    const expiresOn = addDays(dateStr, item.expiresOffset);

    const [created] = await adapter.query<{ id: number }>(
      `INSERT INTO members (branch_id, member_code, full_name, phone, email, joined_on, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [item.branchId, item.code, item.name, item.phone, item.email, joinedOn, item.notes, dateTimeStr]
    );

    if (item.renewed) {
      await adapter.execute(
        `INSERT INTO membership_cycles (member_id, plan_type, starts_on, expires_on, is_renewal, recorded_by, recorded_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6)`,
        [created.id, item.plan, joinedOn, computeExpiry(joinedOn, item.plan), admin.id, dateTimeStr]
      );
    }

    await adapter.execute(
      `INSERT INTO membership_cycles (member_id, plan_type, starts_on, expires_on, is_renewal, recorded_by, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [created.id, item.plan, startsOn, expiresOn, item.renewed ? 1 : 0, admin.id, dateTimeStr]
    );

    for (const v of item.visits) {
      const visitDate = addDays(dateStr, v.dayOffset);
      const hh = String(v.hour).padStart(2, "0");
      const mm = String(v.minute).padStart(2, "0");
      await adapter.execute(
        `INSERT INTO attendance_logs (member_id, branch_id, checked_in_at, checkin_date, checkin_hour, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [created.id, item.branchId, `${visitDate} ${hh}:${mm}:00`, visitDate, v.hour, admin.id]
      );
    }
  }
}

let cachedAdapterPromise: Promise<DbAdapter> | null = null;

export function getDb(overrideSqlitePath?: string): Promise<DbAdapter> {
  if (overrideSqlitePath) {
    return (async () => {
      const adapter = await createSqliteAdapter(overrideSqlitePath);
      await initializeSchemaAndSeed(adapter, true);
      return adapter;
    })();
  }

  if (!cachedAdapterPromise) {
    cachedAdapterPromise = (async () => {
      const url = pgUrl();
      if (!url && isProduction()) {
        throw new Error("DATABASE_URL is required in production.");
      }
      const adapter = url
        ? createPostgresAdapter(url)
        : await createSqliteAdapter(path.join(process.cwd(), "storage", "tohlda-v2.sqlite"));
      await initializeSchemaAndSeed(adapter, isDemoMode());
      return adapter;
    })().catch((err) => {
      cachedAdapterPromise = null;
      throw err;
    });
  }
  return cachedAdapterPromise;
}
