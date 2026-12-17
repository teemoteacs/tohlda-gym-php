CREATE TABLE IF NOT EXISTS members (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_code VARCHAR(32) NOT NULL UNIQUE,
    full_name VARCHAR(180) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    email VARCHAR(190) NOT NULL DEFAULT '',
    messenger_psid VARCHAR(120) NOT NULL DEFAULT '',
    preferred_channel VARCHAR(24) NOT NULL DEFAULT 'sms',
    joined_on DATE NOT NULL,
    notes VARCHAR(500) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS memberships (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_id INT UNSIGNED NOT NULL,
    plan_type ENUM('monthly', 'annual') NOT NULL,
    starts_on DATE NOT NULL,
    expires_on DATE NOT NULL,
    amount_php INT NOT NULL,
    payment_method VARCHAR(40) NOT NULL DEFAULT 'Cash',
    reference_no VARCHAR(80) NOT NULL DEFAULT '',
    is_renewal TINYINT(1) NOT NULL DEFAULT 0,
    paid_at DATETIME NOT NULL,
    INDEX idx_memberships_member_expires (member_id, expires_on),
    INDEX idx_memberships_paid_at (paid_at),
    CONSTRAINT fk_memberships_member FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attendance_logs (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_id INT UNSIGNED NOT NULL,
    checked_in_at DATETIME NOT NULL,
    checkin_date DATE NOT NULL,
    checkin_hour TINYINT UNSIGNED NOT NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'desk',
    INDEX idx_attendance_date (checkin_date),
    INDEX idx_attendance_member (member_id, checked_in_at),
    CONSTRAINT fk_attendance_member FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_templates (
    trigger_type VARCHAR(32) PRIMARY KEY,
    label VARCHAR(120) NOT NULL,
    subject VARCHAR(190) NOT NULL,
    body_template TEXT NOT NULL,
    is_enabled TINYINT(1) NOT NULL DEFAULT 1,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_dispatches (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    member_id INT UNSIGNED NOT NULL,
    trigger_type VARCHAR(32) NOT NULL,
    anchor_date DATE NOT NULL,
    channel VARCHAR(24) NOT NULL,
    recipient VARCHAR(190) NOT NULL,
    rendered_message TEXT NOT NULL,
    delivery_status VARCHAR(32) NOT NULL,
    provider_note VARCHAR(255) NOT NULL DEFAULT '',
    dispatched_at DATETIME NOT NULL,
    UNIQUE KEY uniq_member_trigger_anchor (member_id, trigger_type, anchor_date, channel),
    INDEX idx_dispatches_time (dispatched_at),
    CONSTRAINT fk_dispatches_member FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
