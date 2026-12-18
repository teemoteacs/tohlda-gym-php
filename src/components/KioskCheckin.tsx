"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TohldaLogo } from "@/components/Logo";
import { KioskSignup } from "@/components/KioskSignup";

const PIN_LENGTH = 6;
const SUCCESS_MS = 4000;
const IDLE_MS = 60_000;
const LOCK_MS = 10_000;

type Success = { firstName: string; note: string | null };
type CheckinResponse = {
  ok?: boolean;
  firstName?: string;
  duplicate?: boolean;
  state?: string;
  daysRemaining?: number;
  error?: string;
};

function statusLine(r: CheckinResponse): string | null {
  if (r.duplicate) return "You already checked in a few minutes ago.";
  const days = typeof r.daysRemaining === "number" ? r.daysRemaining : null;
  if (r.state === "expired" || (days !== null && days < 0)) return "Your membership has expired. See the front desk.";
  if (days === 0) return "Your membership ends today.";
  if (days !== null && days <= 7) return `Your membership ends in ${days} ${days === 1 ? "day" : "days"}.`;
  return null;
}

export function KioskNotSetUp() {
  return (
    <main className="kiosk kiosk--unset">
      <div className="kiosk-card kiosk-card--unset">
        <TohldaLogo className="kiosk-logo" />
        <h1 className="kiosk-title">This device isn&apos;t set up for check-in</h1>
        <p className="kiosk-muted">Staff can set it up after signing in.</p>
        <a className="kiosk-link" href="/login">
          Staff sign in
        </a>
      </div>
    </main>
  );
}

export function KioskCheckin({ branchName }: { branchName: string }) {
  const [identifier, setIdentifier] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<Success | null>(null);
  const [locked, setLocked] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [unset, setUnset] = useState(false);
  const [signup, setSignup] = useState(false);
  const signupBtnRef = useRef<HTMLButtonElement>(null);

  const idRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const pinNow = useRef("");
  useEffect(() => {
    pinNow.current = pin;
  }, [pin]);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    setIdentifier("");
    setPin("");
    setError(null);
    setSuccess(null);
    setBusy(false);
    requestAnimationFrame(() => idRef.current?.focus());
  }, []);

  const bumpIdle = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      setIdentifier("");
      setPin("");
      setError(null);
    }, IDLE_MS);
  }, []);

  useEffect(() => {
    idRef.current?.focus();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(reset, SUCCESS_MS);
    return () => clearTimeout(t);
  }, [success, reset]);

  useEffect(() => {
    if (!locked) return;
    setCanRetry(false);
    const t = setTimeout(() => setCanRetry(true), LOCK_MS);
    return () => clearTimeout(t);
  }, [locked]);

  useEffect(() => {
    if (shakeKey > 0) pinRef.current?.focus();
  }, [shakeKey]);

  const submit = useCallback(
    async (id: string, code: string) => {
      const trimmed = id.trim();
      if (busy || !trimmed || code.length !== PIN_LENGTH) return;
      setBusy(true);
      setError(null);
      try {
        const res = await fetch("/api/kiosk/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: trimmed, pin: code }),
          cache: "no-store",
        });
        const data = (await res.json().catch(() => ({}))) as CheckinResponse;
        if (res.ok && data.ok) {
          if (idleTimer.current) clearTimeout(idleTimer.current);
          setIdentifier("");
          setPin("");
          setSuccess({ firstName: data.firstName ?? "", note: statusLine(data) });
          return;
        }
        setPin("");
        if (res.status === 403) {
          setIdentifier("");
          setUnset(true);
          return;
        }
        setError(data.error ?? "Check-in failed. Try again.");
        setShakeKey((k) => k + 1);
        if (res.status === 429) setLocked(true);
      } catch {
        setPin("");
        setError("Couldn't reach the server. Try again.");
        setShakeKey((k) => k + 1);
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  const pushDigit = (d: string) => {
    if (locked || busy) return;
    bumpIdle();
    setError(null);
    const current = pinNow.current;
    if (current.length >= PIN_LENGTH) return;
    const next = current + d;
    pinNow.current = next;
    setPin(next);
    if (next.length === PIN_LENGTH && identifier.trim()) void submit(identifier, next);
  };

  const popDigit = () => {
    if (locked || busy) return;
    bumpIdle();
    pinNow.current = pinNow.current.slice(0, -1);
    setPin(pinNow.current);
  };

  if (unset) return <KioskNotSetUp />;

  if (signup) {
    return (
      <main className="kiosk kiosk--signup">
        <KioskSignup
          onClose={() => {
            setSignup(false);
            setIdentifier("");
            setPin("");
            setError(null);
            requestAnimationFrame(() => signupBtnRef.current?.focus());
          }}
        />
      </main>
    );
  }

  if (success) {
    return (
      <main className="kiosk kiosk--done" onPointerDown={reset} onKeyDown={reset} role="status" aria-live="polite">
        <div className="kiosk-done">
          <h1 className="kiosk-done-title">
            Checked in{success.firstName ? `, ${success.firstName}` : ""}.
          </h1>
          {success.note ? <p className="kiosk-done-note">{success.note}</p> : null}
          <div className="kiosk-timer" aria-hidden="true">
            <span />
          </div>
        </div>
        <button type="button" className="kiosk-sr" onClick={reset} autoFocus>
          Done
        </button>
      </main>
    );
  }

  const ready = identifier.trim().length > 0 && pin.length === PIN_LENGTH && !busy && !locked;
  const disabled = locked || busy;

  return (
    <main className="kiosk">
      <form
        className="kiosk-card"
        autoComplete="off"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit(identifier, pin);
        }}
      >
        <header className="kiosk-head">
          <TohldaLogo className="kiosk-logo" />
          <p className="kiosk-branch">{branchName}</p>
        </header>

        <label className="kiosk-field">
          <span className="kiosk-label">Member code or phone</span>
          <input
            ref={idRef}
            className="kiosk-input"
            name="kiosk-identifier"
            type="text"
            value={identifier}
            disabled={disabled}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="next"
            maxLength={40}
            onChange={(e) => {
              bumpIdle();
              setError(null);
              const v = e.target.value;
              setIdentifier(/[a-z]/i.test(v) ? v.toUpperCase() : v);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (pin.length === PIN_LENGTH) void submit(identifier, pin);
              else pinRef.current?.focus();
            }}
          />
        </label>

        <div className="kiosk-field">
          <span className="kiosk-label" id="kiosk-pin-label">
            PIN
          </span>
          <div
            className="kiosk-pin"
            key={shakeKey}
            data-shake={shakeKey > 0 ? "" : undefined}
            onClick={() => pinRef.current?.focus()}
          >
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <span key={i} className="kiosk-dot" data-on={i < pin.length ? "" : undefined} />
            ))}
            {/* Uncontrolled and always emptied: the PIN never sits in the DOM. */}
            <input
              ref={pinRef}
              className="kiosk-pin-input"
              aria-labelledby="kiosk-pin-label"
              aria-describedby="kiosk-pin-count"
              name="kiosk-pin"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              disabled={disabled}
              defaultValue=""
              onInput={(e) => {
                const el = e.currentTarget;
                const digits = el.value.replace(/\D/g, "");
                el.value = "";
                for (const d of digits) pushDigit(d);
              }}
              onKeyDown={(e) => {
                if (e.key === "Backspace") {
                  e.preventDefault();
                  popDigit();
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  void submit(identifier, pin);
                }
              }}
            />
          </div>
          <span id="kiosk-pin-count" className="kiosk-sr">
            {pin.length} of {PIN_LENGTH} digits entered
          </span>
          <p className="kiosk-error" role="alert">
            {error ?? ""}
          </p>
        </div>

        {locked ? (
          <button
            type="button"
            className="kiosk-submit"
            disabled={!canRetry}
            onClick={() => {
              setLocked(false);
              setError(null);
              requestAnimationFrame(() => pinRef.current?.focus());
            }}
          >
            Try again
          </button>
        ) : (
          <>
            <div className="kiosk-keypad" role="group" aria-label="PIN keypad">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button key={d} type="button" className="kiosk-key" disabled={disabled} onClick={() => pushDigit(d)}>
                  {d}
                </button>
              ))}
              <button
                type="button"
                className="kiosk-key kiosk-key--muted"
                disabled={disabled || (!pin && !identifier)}
                onClick={() => {
                  setPin("");
                  setIdentifier("");
                  setError(null);
                  idRef.current?.focus();
                }}
              >
                Clear
              </button>
              <button type="button" className="kiosk-key" disabled={disabled} onClick={() => pushDigit("0")}>
                0
              </button>
              <button
                type="button"
                className="kiosk-key kiosk-key--muted"
                aria-label="Delete last digit"
                disabled={disabled || !pin}
                onClick={popDigit}
              >
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 5h11v14H9l-6-7z" />
                  <path d="M13 9.5l5 5M18 9.5l-5 5" />
                </svg>
              </button>
            </div>
            <button type="submit" className="kiosk-submit" disabled={!ready}>
              {busy ? "Checking in…" : "Check in"}
            </button>
          </>
        )}
        <button
          ref={signupBtnRef}
          type="button"
          className="kiosk-signup-link"
          onClick={() => {
            if (idleTimer.current) clearTimeout(idleTimer.current);
            setError(null);
            setSignup(true);
          }}
        >
          New here? Sign up
        </button>
      </form>
    </main>
  );
}
