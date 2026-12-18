"use client";

import { useEffect, useRef, useState } from "react";
import { IconSettings } from "./Icons";

/** Quiet popover at the foot of the sidebar: account, theme, sign out. */
export function SettingsMenu({
  theme,
  onAccount,
  onToggleTheme,
  onSignOut,
}: {
  theme: "dark" | "light";
  onAccount: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function run(action: () => void) {
    setOpen(false);
    buttonRef.current?.focus();
    action();
  }

  function onMenuKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div className="settings" ref={wrapRef}>
      {open && (
        <div className="settings-menu" role="menu" aria-label="Settings" onKeyDown={onMenuKey}>
          <button type="button" role="menuitem" className="settings-item" onClick={() => run(onAccount)}>
            Account and kiosk
          </button>
          <button type="button" role="menuitem" className="settings-item" onClick={() => run(onToggleTheme)}>
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <button type="button" role="menuitem" className="settings-item" onClick={() => run(onSignOut)}>
            Sign out
          </button>
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        className="nav-link side-settings"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconSettings className="nav-icon" />
        <span>Settings</span>
      </button>
    </div>
  );
}
