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

## UI invariants

1. Use custom easing tokens (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`). Never use `transition: all`, `ease-in`, or `scale(0)`.
2. Keep interactive transitions under `200ms`. Modals and drawers stay between `200ms` and `320ms`.
3. Gate all `:hover` styles behind `@media (hover: hover) and (pointer: fine)`.
4. Keep input font sizes at `16px` minimum.
5. Apply `font-variant-numeric: tabular-nums` to counters, dates, and countdowns.
6. Prevent flex and grid blowouts with `min-width: 0` on text columns and `overflow-wrap: anywhere` on emails.

## Security invariants

1. Never ship default credentials or a fallback secret to production. `SESSION_SECRET` and `CRON_SECRET` are required there.
2. Throw `UserError` for messages a user may see. Anything else returns a generic 500 through `apiFailure`.
3. Members never get a dashboard. The kiosk records attendance only and shows a first name.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
