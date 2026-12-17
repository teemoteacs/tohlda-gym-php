# Agent instructions

This repository uses Next.js 15 App Router, TypeScript, and dual storage (`@neondatabase/serverless` Postgres on Vercel when `DATABASE_URL` is set, Node 22 `node:sqlite` locally).

## Required skills

Install both team skill bundles before editing code or UI:

- `https://github.com/backnotprop/pstack`
- `https://github.com/emilkowalski/skills`

Run `./scripts/install-skills.ps1` on Windows or `./scripts/install-skills.sh` on macOS and Linux.

## Scope and invariants

1. Stay inside **Item #2 (Member Login & Profile System)**. Do not add billing, payment amounts, or revenue accounting tables unless approved separately.
2. Enforce `resolveAllowedBranchId(session, requestedBranch)` on every API route so Front-Desk Staff cannot read or mutate another branch.
3. Derive `MembershipState`, `daysRemaining`, `isInactive30Days`, and `isReturning` in `src/lib/domain.ts` instead of storing mutable status flags.
4. Keep `notification_dispatches` keyed on `(member_id, trigger_type, anchor_date)` so daily Vercel Cron runs are idempotent.
5. Run `npm run typecheck && npm test && npm run build` before committing.
