# TOHLDA Fitness Gym — Deployment & Operations Manual

This manual covers deploying **TOHLDA Fitness Gym Member Login & Profile System** to **Vercel (Hobby / Free)** with **Neon Postgres (Free)**, verifying every safeguard, and handling common production issues.

---

## 1. Pre-Deploy Checklist (Before Going Live)

Confirm these items with the gym owner before opening production:

1. **Merge `feat/tohlda-paper-forms` into `main`** on GitHub (`teemoteacs/tohlda-gym-php`).
2. **Real branch names & addresses:** Default bootstrap creates `Branch 1` and `Branch 2`. Ask the owner for the exact branch names/addresses (update via Neon SQL or admin setup).
3. **Owner's Admin email:** Decide which email gets the single `Admin (All Branches)` account, and which emails get `Front-Desk Staff` accounts for Branch 1 and Branch 2.
4. **Email reminder mode:**
   - **Preview-only (zero setup, ₱0):** Leave `RESEND_API_KEY` empty. Reminders are still computed, logged, and ready to copy-paste into SMS/Messenger.
   - **Live email (free tier, 100 emails/day):** Create a free [Resend](https://resend.com) account, verify the gym's domain (or use Resend's onboarding sender for testing), and set `RESEND_API_KEY` + `MAIL_FROM`.
5. **Kiosk hardware check:** Each branch front-desk PC or tablet needs a modern browser (Chrome, Edge, or Safari) over HTTPS (Vercel provides HTTPS automatically). A webcam is recommended for self-signup photos, and a file-upload fallback is built in if a device has no camera.

---

## 2. Step-by-Step Deployment (Vercel + Neon)

### Step 1: Create the Vercel Project
1. Go to [vercel.com/new](https://vercel.com/new) and import `teemoteacs/tohlda-gym-php`.
2. Keep the default **Next.js** framework preset. Do not change the Build Command (`next build`) or Output Directory.
3. Click **Deploy** once (it will build, then fail health check until `DATABASE_URL` and secrets are added in Steps 2–3 — this is expected).

### Step 2: Attach Neon Postgres (Free Tier)
1. In your Vercel project dashboard, open the **Storage** tab.
2. Click **Create Database** -> **Neon (Serverless Postgres)** -> choose the **Free** plan and the **Singapore (`ap-southeast-1`)** region (lowest latency for the Philippines).
3. Connect the database to **Production** (and Preview if desired). Vercel automatically adds `DATABASE_URL` and `POSTGRES_URL` to your project environment variables.

### Step 3: Set Required Environment Variables
Open **Settings -> Environment Variables** in Vercel and add these for **Production**:

| Variable | Required? | How to generate / value |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Auto-added by Neon integration in Step 2 |
| `SESSION_SECRET` | Yes | Run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (64 hex chars; must be >= 32 chars) |
| `CRON_SECRET` | Yes | Run `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` (Vercel Cron sends this automatically as `Authorization: Bearer <CRON_SECRET>`) |
| `BOOTSTRAP_ADMIN_EMAIL` | First deploy only | Owner's admin email, e.g. `admin@tohldagym.ph` |
| `BOOTSTRAP_ADMIN_PASSWORD` | First deploy only | Strong password, **10+ characters**, must not contain the email prefix, at least 4 distinct characters |
| `GYM_NAME` | Optional | `TOHLDA Fitness Gym` (default) |
| `APP_TIMEZONE` | Optional | `Asia/Manila` (default) |
| `RESEND_API_KEY` | Optional | From Resend dashboard (leave blank for preview-only outbox) |
| `MAIL_FROM` | Optional | e.g. `TOHLDA Fitness Gym <hello@tohldagym.ph>` |
| `DEMO_MODE` | Keep unset (`0`) | Never set to `1` in production |

### Step 4: Redeploy & Verify `/api/health`
1. In Vercel **Deployments**, click **Redeploy** on the latest commit so the new environment variables take effect.
2. Open `https://<your-domain>.vercel.app/api/health` in your browser.
3. Confirm the JSON response shows:
   ```json
   {
     "ok": true,
     "ready": true,
     "database": "connected",
     "dialect": "postgres",
     "checks": {
       "production": true,
       "demoMode": false,
       "sessionSecret": true,
       "cronSecret": true,
       "emailLive": false,
       "bootstrapAdminPending": true
     }
   }
   ```
   - If `ok` is `false`, `DATABASE_URL` is missing or Neon rejected the connection.
   - If `ready` is `false`, check whether `sessionSecret` or `cronSecret` is `false`.

### Step 5: First Admin Login & Cleanup
1. Open `https://<your-domain>.vercel.app/login` and sign in with `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.
2. **Immediately go back to Vercel -> Settings -> Environment Variables and DELETE `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`**, then redeploy (or wait for the next deploy). Leaving them unset after bootstrap prevents accidental exposure and turns `bootstrapAdminPending` to `false` in `/api/health`.
3. Inside the app, open the **Staff** tab and create the Branch 1 and Branch 2 Front-Desk Staff accounts.

### Step 6: Set Up Branch Kiosks (`/checkin`)
On each branch's front-desk tablet or PC:
1. Sign in as that branch's Front-Desk Staff (or Admin).
2. Open the **Settings** menu -> **Set up this device as the check-in kiosk**.
3. The device receives a branch-locked signed cookie and opens `/checkin`.
4. Members can check in with their Member Code (or Phone) + 6-digit PIN, or tap **New member? Sign up** to submit their profile, photo, and TOHLDA Waiver to the staff **Sign-ups** queue.

### Step 7: Rename Branches (Optional, via Neon SQL Editor)
If the owner wants real branch names/addresses (e.g. "TOHLDA Branch 1 - Makati"), open **Neon Console -> SQL Editor** and run:
```sql
UPDATE branches SET name = 'Branch 1 - <Location>', address = '<Full Address>' WHERE slug = 'branch-1';
UPDATE branches SET name = 'Branch 2 - <Location>', address = '<Full Address>' WHERE slug = 'branch-2';
```

---

## 3. Built-In Fallbacks & Safeguards

The app includes these automatic fallbacks so the gym stays operational even when external services hiccup:

| Failure Scenario | Automatic Fallback |
| --- | --- |
| **Neon Postgres cold-start / transient disconnect** | `createPostgresAdapter` automatically retries transient network/cold-start errors up to 2 times with backoff (250ms, 600ms) before failing. |
| **Upgrading an existing Neon DB to 5 TOHLDA packages** | `initializeSchemaAndSeed` automatically adds all new profile/checkout columns (`ALTER TABLE ... ADD COLUMN`) and replaces the old 2-plan `CHECK` constraint with the 5-package constraint (`monthly`, `quarterly`, `semiannual`, `annual`, `consumable`). |
| **Resend API key missing or Resend outage** | Without `RESEND_API_KEY`, reminders save cleanly as `preview_outbox` so staff can copy templates manually. With a key, outbound calls enforce an 8-second timeout (`AbortSignal.timeout(8000)`); a single failure marks that row `failed` without crashing the batch or cron job. |
| **Duplicate reminder runs** | `notification_dispatches` enforces a unique `(member_id, trigger_type, anchor_date)` key. Re-running reminders manually or via cron never sends duplicate emails. |
| **Kiosk device has no webcam or camera is blocked** | `/checkin` self-signup displays an **Upload photo instead** fallback button that resizes and compresses any image file to the required JPEG format on-device. |
| **Front-desk double-tap on check-in or renewal** | Check-ins ignore duplicate taps within 10 minutes; renewals block accidental double-clicks within the cooldown window. |
| **Unhandled UI crash** | Both `src/app/error.tsx` and `src/app/global-error.tsx` catch runtime errors and offer one-click **Try again** and **Go to front desk / sign in** recovery links. |
| **Wrong-password brute force at shared front desk** | Per-account lock triggers after 5 wrong tries (15-minute cooldown), while the shared desk IP threshold is higher so one typo never locks out other staff on the same Wi-Fi. |
| **Vercel Cron fails or Hobby plan schedule drifts** | Staff can trigger the exact same idempotent reminder run anytime from the **Reminders** tab (**Run automated reminders** button). |
| **Database backup / vendor lock-in** | Admin can download a full **JSON backup** (all tables, zero password/PIN hashes) and UTF-8 BOM **CSV exports** (Members + Attendance with Time In / Time Out) for Excel or Google Sheets at any time. |

---

## 4. Troubleshooting & Emergency Recovery

### A. "The app shows 500 or `/api/health` returns `database: error`"
1. Check Vercel **Settings -> Environment Variables** for `DATABASE_URL`.
2. Open **Neon Console** and confirm the project is active (free tier wakes automatically, but check if storage/compute quota was exceeded).
3. Check Vercel **Logs** for the exact startup error (e.g., `SESSION_SECRET must be set to at least 32 characters in production`).

### B. "Vercel Cron (`/api/cron/daily`) returns 401"
1. Confirm `CRON_SECRET` is set in Vercel **Production** environment variables.
2. Redeploy after adding `CRON_SECRET`.
3. Note: `vercel.json` schedules `/api/cron/daily` at `0 0 * * *` (00:00 UTC = **08:00 AM Asia/Manila** daily), which is compatible with the **Vercel Hobby (Free)** plan (1 cron run per day).

### C. "Admin forgot their password and is locked out"
If another Admin exists, they can reset it from the **Staff** tab. If the **only** Admin is locked out:
1. Open **Neon Console -> SQL Editor**.
2. Clear any active login lock:
   ```sql
   DELETE FROM login_attempts;
   ```
3. To re-run first-admin bootstrap safely (only if you want a fresh admin account), either insert/update the admin password hash generated locally via `node -e "import('./src/lib/auth.ts').then(m => console.log(m.hashPassword('NewStrongPass123!')))"` and run:
   ```sql
   UPDATE users SET password_hash = '<PASTE_HASH>', session_version = session_version + 1, is_active = 1 WHERE email = 'admin@tohldagym.ph';
   ```
   All old sessions for that account are invalidated immediately.

### D. "A branch kiosk device was lost or stolen"
1. Sign in as **Admin**.
2. Open **Settings -> Revoke all kiosks**.
3. Every enrolled kiosk cookie across all branches is invalidated immediately; re-enroll only the authorized front-desk devices.

### E. "Local development SQLite error after pulling schema changes"
Delete the local dev SQLite file and restart:
```powershell
Remove-Item storage\*.sqlite* -Force
npm run dev
```

---

## 5. Verification Commands (Before Every Deploy)

Run these three commands locally before merging to `main`:
```bash
npm run typecheck
npm test
npm run build
```
All three must exit with code `0`.
