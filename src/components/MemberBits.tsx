"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { MemberSnapshot } from "@/lib/domain";
import { StatusMark, type StatusTone } from "./StatusMark";

/** 'Jan 6', with the year only when it is not the current year. */
export function shortDay(dateStr: string | null, todayDateStr: string): string {
  if (!dateStr) return "Never";
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  const sameYear = String(y) === todayDateStr.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function lastVisitLabel(m: MemberSnapshot, todayDateStr: string): string {
  if (!m.lastCheckinAt) return "Never";
  if (m.lastCheckinAt.slice(0, 10) === todayDateStr) return "Today";
  return shortDay(m.lastCheckinAt, todayDateStr);
}

/** The single exception a member shows, or null when all is fine. */
export function memberMark(m: MemberSnapshot): { tone: StatusTone; text: string } | null {
  const d = m.daysRemaining;
  if (d < 0) {
    const over = Math.abs(d);
    return { tone: "act", text: over === 1 ? "Expired yesterday" : `Expired ${over} days ago` };
  }
  if (d === 0) return { tone: "act", text: "Ends today" };
  if (d <= 7) return { tone: "watch", text: d === 1 ? "Ends tomorrow" : `Ends in ${d} days` };
  if (m.isInactive30Days) return { tone: "quiet", text: `Away ${m.daysSinceActivity} days` };
  return null;
}

export function MemberMark({ member }: { member: MemberSnapshot }) {
  const mark = memberMark(member);
  return mark ? <StatusMark tone={mark.tone}>{mark.text}</StatusMark> : null;
}

/** Plain-text status for detail views, stated once. */
export function memberStateSentence(m: MemberSnapshot): string {
  return memberMark(m)?.text ?? `Active, ${m.daysRemaining} days left`;
}

export function needsRenewal(m: MemberSnapshot): boolean {
  return m.daysRemaining <= 0;
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  /** When set, selecting asks this question first. */
  confirm?: { question: string; action: string };
  disabled?: boolean;
}

/** Quiet '...' overflow menu. Keyboard operable; closes on Escape and outside click; focus returns. */
export function OverflowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<MenuItem | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();

  function close(returnFocus = true) {
    setOpen(false);
    setPending(null);
    if (returnFocus) btnRef.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const width = 200;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width));
    const below = r.bottom + 4;
    const menuH = menuRef.current?.offsetHeight ?? 180;
    const top = below + menuH > window.innerHeight - 8 ? Math.max(8, r.top - menuH - 4) : below;
    setPos({ top, left });
  }, [open, pending]);

  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();
  }, [open, pending]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        close();
      }
    }
    function onScroll() {
      close(false);
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  function onMenuKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    const btns = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      btns[(i + 1) % btns.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      btns[(i - 1 + btns.length) % btns.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      btns[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      btns[btns.length - 1]?.focus();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="btn btn-ghost btn-sm icon-btn overflow-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="3.5" cy="8" r="1.4" fill="currentColor" />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" />
          <circle cx="12.5" cy="8" r="1.4" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={id}
          className="overflow-menu"
          role={pending ? "group" : "menu"}
          aria-label={pending ? pending.confirm?.question : label}
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          onKeyDown={onMenuKey}
        >
          {pending?.confirm ? (
            <div className="overflow-confirm">
              <p>{pending.confirm.question}</p>
              <div className="overflow-confirm-btns">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPending(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm tone-danger"
                  onClick={() => {
                    const item = pending;
                    close();
                    item.onSelect();
                  }}
                >
                  {pending.confirm.action}
                </button>
              </div>
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={`overflow-item${item.danger ? " is-danger" : ""}`}
                disabled={item.disabled}
                onClick={() => {
                  if (item.confirm) {
                    setPending(item);
                    return;
                  }
                  close();
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            ))
          )}
        </div>
      )}
    </>
  );
}
