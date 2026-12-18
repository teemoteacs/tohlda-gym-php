# TOHLDA Fitness Gym — Member Login & Profile System

Next.js App Router and TypeScript application built for **free Vercel hosting** with Neon Postgres in production and built-in Node 22 SQLite in local development.

Scoped strictly to **Item #2 (Member Login & Profile System, ₱2,500)** with full multi-branch functionality:

- **Secure Login and Roles.** `scrypt` password hashing, HMAC-signed HTTP-only cookies, and server-enforced Admin (All Branches) versus Front-Desk Staff (Single Branch) access control.
- **2 Gym Branches.** Separate member directories and attendance streams for Branch 1 and Branch 2, plus a combined All Branches dashboard for Admin.
- **Member Directory and Status Tracker.** Create, edit, renew, and inspect member profiles with derived lifecycle flags for Active, Expiring (7-day and 3-day), Expires Today, Expired, and 30-day Inactive members.
- **Front-Desk Check-in and Attendance.** Quick check-in bar (`/` shortcut), 10-minute duplicate-tap guard, hourly traffic chart, and 7-day trend chart.
- **Exports, Backups, and Free Email Reminders.** UTF-8 BOM CSV exports for Excel and Google Sheets, Admin JSON backup download, and a daily Vercel Cron job (`/api/cron/daily`) for idempotent Resend free-tier email reminders.

## Default local login accounts

- **Admin (All Branches):** `admin@tohlda.ph` / `tohlda-admin`
- **Front-Desk Staff (Branch 1):** `branch1@tohlda.ph` / `tohlda-staff1`
- **Front-Desk Staff (Branch 2):** `branch2@tohlda.ph` / `tohlda-staff2`

## Run locally

1. Install dependencies:

	```powershell
	npm install
	```

2. Run the verification suite:

	```powershell
	npm test
	```

3. Start the local server (auto-creates `storage/tohlda.sqlite` with both branches and sample members):

	```powershell
	npm run dev
	```

4. Open `http://127.0.0.1:3000`.

## Deploy free on Vercel

1. Import `teemoteacs/tohlda-gym-php` in Vercel.
2. Add **Neon Postgres** (free tier) from the Vercel Marketplace so `DATABASE_URL` is injected automatically.
3. Set `SESSION_SECRET` (32+ random hex chars) and `CRON_SECRET` in Vercel Environment Variables.
4. Optional: add `RESEND_API_KEY` and `MAIL_FROM` to enable live free-tier email reminders (3,000 emails per month). Set `HIDE_DEMO_HINTS=1` in production to hide the demo login chips.
