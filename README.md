# TOHLDA Fitness Gym — Member Login & Profile System

Next.js App Router and TypeScript application built for **free Vercel hosting** with Neon Postgres in production and built-in Node 22 SQLite in local development.

Scoped strictly to **Item #2 (Member Login & Profile System, ₱2,500)** with full multi-branch functionality:

- **Secure Login and Roles.** `scrypt` password hashing, HMAC-signed HTTP-only cookies, and server-enforced Admin (All Branches) versus Front-Desk Staff (Single Branch) access control.
- **2 Gym Branches.** Separate member directories and attendance streams for Branch 1 and Branch 2, plus a combined All Branches dashboard for Admin.
- **Member Directory and Status Tracker.** Create, edit, renew, and inspect member profiles with derived lifecycle flags for Active, Expiring (7-day and 3-day), Expires Today, Expired, and 30-day Inactive members.
- **Front-Desk Check-in and Attendance.** Quick check-in bar (`/` shortcut), 10-minute duplicate-tap guard, hourly traffic chart, and 7-day trend chart.
- **Exports, Backups, and Free Email Reminders.** UTF-8 BOM CSV exports for Excel and Google Sheets, Admin JSON backup download, and a daily Vercel Cron job (`/api/cron/daily`) for idempotent Resend free-tier email reminders.

## Gym kiosk (member check-in)

Members do not get a dashboard. A tablet or PC left in the gym records attendance and shows a short confirmation.

1. Staff register the member. The app shows a six-digit PIN once. Give it to the member. Staff can issue a new PIN from the member drawer.
2. A staff member signs in on the gym device and chooses **Set up this device as the check-in kiosk**. The device keeps a signed cookie tied to its branch and opens `/checkin`.
3. Members type their member code or phone number and their PIN. The kiosk shows their first name and, if it matters, that the membership has ended or is about to.

Admins can sign out every kiosk from the same screen. Five wrong tries lock that code and that device address for 15 minutes. There is no facial recognition: biometric data needs consent and storage rules under the Philippine Data Privacy Act that a gym front desk does not need to take on.

## Local demo accounts

Demo accounts and sample members exist only in local development without `DATABASE_URL` (or with `DEMO_MODE=1`). Never enable them against a real database.

- **Admin (All Branches):** `admin@tohlda.ph` / `tohlda-admin`
- **Front-Desk Staff (Branch 1):** `branch1@tohlda.ph` / `tohlda-staff1`
- **Front-Desk Staff (Branch 2):** `branch2@tohlda.ph` / `tohlda-staff2`

## Run locally

1. `npm install`
2. `npm test`
3. `npm run dev` creates `storage/tohlda-v2.sqlite` with both branches and sample members.
4. Open `http://127.0.0.1:3000`.

## Deploy on Vercel

1. Import `teemoteacs/tohlda-gym-php` in Vercel and add **Neon Postgres** so `DATABASE_URL` is set.
2. Set `SESSION_SECRET` (32+ random characters) and `CRON_SECRET`. Production refuses to run without them.
3. Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` (10+ characters) for the first deploy, sign in, then remove both. No demo data or demo passwords are created in production.
4. Optional: `RESEND_API_KEY` and `MAIL_FROM` for live email reminders. Without them reminders are saved as previews only.
5. `GET /api/health` returns 200 when the database answers. Use it for uptime checks.

## Security notes

- Sessions are signed, HTTP-only, SameSite cookies valid for 3 days, re-checked against the database on every request, so disabling an account, resetting its password or changing it ends its sessions at once.
- Passwords use scrypt and must be 10+ characters. Sign-in is throttled per account and per address; timing is equalised for unknown accounts.
- Mutating API calls from another origin are rejected, and every response carries CSP, frame, referrer and permission headers.
- Branch scope is enforced in the repository layer, not only the routes. CSV exports neutralise spreadsheet formulas. Backups never include password or PIN hashes.
