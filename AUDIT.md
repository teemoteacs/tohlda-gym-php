# Audit log

First audit: merge of `feat/vercel-login-system` into `main` (70 files, +6287 / -3882). Second pass: independent security and UI reviews after the fixes. Status as of the last commit on `main`.

## First audit: all resolved

| # | Finding | Result |
|---|---------|--------|
| 1 | PHP redesign deleted by the merge | Logo intro, check-in focus, theme and dialogs ported to the React app |
| 2 | PHP dev server no longer valid | Replaced by `npm run dev` (port 3000) |
| 3 | Default credentials seeded | Demo accounts only in local development; production creates the first admin from `BOOTSTRAP_ADMIN_*` |
| 4 | Hardcoded session secret | `SESSION_SECRET` (32+ chars) required in production |
| 5 | Cron open without `CRON_SECRET` | Closed in production when unset; timing-safe compare |
| 6 | `npm audit`: 1 high, 1 moderate | Next 16.5.3, 0 vulnerabilities |
| 7 | No login rate limit | Per account and per address; timing equalised for unknown accounts |
| 8 | Stateless 7-day session | Account re-checked on every request; password change or reset ends old sessions; 3-day lifetime |
| 9 | Branch scope | Enforced in the repository; reviewed route by route, no cross-branch access found |
| 10 | Mojibake page title | Fixed, with a title template |
| 11 | `tsconfig.tsbuildinfo` committed | Untracked and ignored |
| 12 | Docs and invariants dropped | README, AGENTS and `.env.example` rewritten |

## Added since

- Member kiosk at `/checkin`: member code or phone plus a six-digit PIN records attendance only.
- Sign-up tickets: camera photo and consent at the kiosk, staff triage queue, approve or decline.
- Photos are deleted when declined and after 30 days; kept on the member when approved.
- Security headers, origin check on writes, `UserError` and `apiFailure`, CSV formula neutralising, backups without hashes, `/api/health`.

## Independent review findings, all fixed

Security: sessions surviving a password change (medium), double renewals, kiosk limit weaker than it looked, forwarded-for trusted off Vercel.
UI: one account's failures locking the shared front desk (blocker), kiosk-wide lockout, modals that were not dialogs, unlabelled fields, Back button not moving between tabs, missing favicon, intro once per device.

## Known limits

- Logging out clears that browser's cookie only; a copied cookie works until it expires (3 days). Ending all sessions at logout would sign out shared front-desk accounts everywhere.
- Anyone at the kiosk can lock a member out for 15 minutes with five wrong PINs.
- CSP allows inline scripts (`'unsafe-inline'`) because Next injects them; moving to nonces is future work.
- Reminders are email only (Resend). SMS and Messenger keys from the PHP version are gone.
- A fully empty production database has no demo data by design; add members from the app.
