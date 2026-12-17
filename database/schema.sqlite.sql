CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    messenger_psid TEXT NOT NULL DEFAULT '',
    preferred_channel TEXT NOT NULL DEFAULT 'sms',
    joined_on TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    plan_type TEXT NOT NULL CHECK (plan_type IN ('monthly', 'annual')),
    starts_on TEXT NOT NULL,
    expires_on TEXT NOT NULL,
    amount_php INTEGER NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    reference_no TEXT NOT NULL DEFAULT '',
    is_renewal INTEGER NOT NULL DEFAULT 0,
    paid_at TEXT NOT NULL,
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memberships_member_expires ON memberships(member_id, expires_on DESC);
CREATE INDEX IF NOT EXISTS idx_memberships_paid_at ON memberships(paid_at);

CREATE TABLE IF NOT EXISTS attendance_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    checked_in_at TEXT NOT NULL,
    checkin_date TEXT NOT NULL,
    checkin_hour INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'desk',
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance_logs(checkin_date);
CREATE INDEX IF NOT EXISTS idx_attendance_member ON attendance_logs(member_id, checked_in_at DESC);

CREATE TABLE IF NOT EXISTS message_templates (
    trigger_type TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    subject TEXT NOT NULL,
    body_template TEXT NOT NULL,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_dispatches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_id INTEGER NOT NULL,
    trigger_type TEXT NOT NULL,
    anchor_date TEXT NOT NULL,
    channel TEXT NOT NULL,
    recipient TEXT NOT NULL,
    rendered_message TEXT NOT NULL,
    delivery_status TEXT NOT NULL,
    provider_note TEXT NOT NULL DEFAULT '',
    dispatched_at TEXT NOT NULL,
    UNIQUE(member_id, trigger_type, anchor_date, channel),
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dispatches_time ON notification_dispatches(dispatched_at DESC);
