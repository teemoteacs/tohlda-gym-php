# Agent instructions

This repository uses pure PHP 8.2 with PDO (SQLite in local development, MySQL or MariaDB in production) and zero external runtime frameworks.

## Required skills

Install both team skill bundles before editing code or UI:

- `https://github.com/backnotprop/pstack` (`poteto-mode`, `architect`, `unslop`, `technical-writing`, `no-comments`, and the `principle-*` skills)
- `https://github.com/emilkowalski/skills` (`emil-design-eng`, `mobile-native`, `break-ui`, `review-animations`)

Run `./scripts/install-skills.ps1` on Windows or `./scripts/install-skills.sh` on macOS and Linux.

## Domain invariants

1. Do not store derived membership status flags on `members`. Compute `MembershipState`, `daysRemaining`, `isInactive30Days`, and `isReturning` in `App\Domain\MemberSnapshot` from `starts_on`, `expires_on`, `last_checkin_at`, `cycle_count`, and the reference date.
2. Keep reminder runs idempotent. Every dispatch row in `notification_dispatches` is keyed by `(member_id, trigger_type, anchor_date, channel)` so running `php bin/run-reminders.php` multiple times on the same day never sends duplicate messages.
3. Validate external inputs at HTTP and CLI boundaries. Keep domain calculations pure.
4. Write self-explanatory PHP without inline commentary.

## UI invariants

1. Use custom easing tokens (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`). Never use `transition: all`, `ease-in`, or `scale(0)`.
2. Keep interactive transitions under `200ms` (`120ms` press feedback with `transform: scale(0.97)` on `:active`). Modals and drawers stay between `200ms` and `320ms`.
3. Gate all `:hover` styles behind `@media (hover: hover) and (pointer: fine)`.
4. Keep input font sizes at `16px` minimum so mobile browsers never auto-zoom on focus.
5. Apply `font-variant-numeric: tabular-nums` to all KPI counters, currency figures, dates, and countdown badges.
6. Prevent flex and grid blowouts with `min-width: 0` on text columns, `overflow-wrap: anywhere` on emails, and `flex-shrink: 0` on avatars, badges, and action buttons.

## Verification

Run `php tests/verify.php` before every commit. Every check must pass against the real database and HTTP entry point.
