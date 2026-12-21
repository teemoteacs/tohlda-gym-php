"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PLAN_OPTIONS, type PlanType, TOHLDA_WAIVER_TEXT, planLabel } from "@/lib/domain";

const IDLE_MS = 90_000;
const DONE_MS = 12_000;
const NOTE_MAX = 300;
const MAX_BYTES = 150 * 1024;
const MIN_BYTES = 2 * 1024;
const CAMERA_MESSAGE = "We need a camera photo to sign you up. Allow camera access in the browser, or ask the front desk.";
const CONSENT_TEXT = TOHLDA_WAIVER_TEXT;

type Step = "details" | "photo" | "review" | "done";
type Plan = PlanType;
type Cam = "starting" | "live" | "blocked";

function decodedBytes(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

function captureJpeg(video: HTMLVideoElement): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  let scale = Math.min(1, 640 / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  for (let attempt = 0; attempt < 6; attempt++) {
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    // Mirror so the still matches the preview the person saw.
    ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    for (let q = 0.8; q >= 0.39; q -= 0.1) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (!url.startsWith("data:image/jpeg")) return null;
      if (decodedBytes(url) < MAX_BYTES) {
        canvas.width = 0;
        return url;
      }
    }
    scale *= 0.8;
  }
  canvas.width = 0;
  return null;
}

function captureImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      if (!iw || !ih) {
        resolve(null);
        return;
      }
      let scale = Math.min(1, 640 / Math.max(iw, ih));
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }
      for (let attempt = 0; attempt < 6; attempt++) {
        canvas.width = Math.max(1, Math.round(iw * scale));
        canvas.height = Math.max(1, Math.round(ih * scale));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (let q = 0.8; q >= 0.39; q -= 0.1) {
          const url = canvas.toDataURL("image/jpeg", q);
          if (!url.startsWith("data:image/jpeg")) {
            canvas.width = 0;
            resolve(null);
            return;
          }
          if (decodedBytes(url) < MAX_BYTES) {
            canvas.width = 0;
            resolve(url);
            return;
          }
        }
        scale *= 0.8;
      }
      canvas.width = 0;
      resolve(null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function KioskSignup({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<Step>("details");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [address, setAddress] = useState("");
  const [medicalConditions, setMedicalConditions] = useState("");
  const [allergies, setAllergies] = useState("");
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [note, setNote] = useState("");
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [cam, setCam] = useState<Cam>("starting");
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<string | null>(null);
  const [ticket, setTicket] = useState<number | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sendingRef = useRef(false);
  const idleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const camGen = useRef(0);
  const stopCamera = useCallback(() => {
    camGen.current++;
    const s = streamRef.current;
    streamRef.current = null;
    if (s) for (const t of s.getTracks()) t.stop();
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const finish = useCallback(() => {
    stopCamera();
    setPhoto(null);
    closeRef.current();
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    stopCamera();
    const gen = camGen.current;
    setCam("starting");
    setPhotoError(null);
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCam("blocked");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (gen !== camGen.current) {
        // Cancelled while the browser was asking: never keep this stream.
        for (const t of s.getTracks()) t.stop();
        return;
      }
      streamRef.current = s;
      const v = videoRef.current;
      if (v) {
        v.srcObject = s;
        await v.play().catch(() => undefined);
      }
      setCam("live");
    } catch {
      if (gen !== camGen.current) return;
      stopCamera();
      setCam("blocked");
    }
  }, [stopCamera]);

  // Camera lives only while the photo step shows the live preview.
  const wantCamera = step === "photo" && !photo;
  useEffect(() => {
    if (!wantCamera) return;
    void startCamera();
    const onVis = () => {
      if (document.hidden) stopCamera();
      else void startCamera();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stopCamera();
    };
  }, [wantCamera, startCamera, stopCamera]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    const v = videoRef.current;
    if (cam === "live" && v && streamRef.current && v.srcObject !== streamRef.current) {
      v.srcObject = streamRef.current;
      void v.play().catch(() => undefined);
    }
  }, [cam, photo]);

  // Idle for 90 seconds anywhere in the flow cancels it.
  const bumpIdle = useCallback(() => {
    if (idleRef.current) clearTimeout(idleRef.current);
    idleRef.current = setTimeout(() => finish(), IDLE_MS);
  }, [finish]);
  useEffect(() => {
    bumpIdle();
    return () => {
      if (idleRef.current) clearTimeout(idleRef.current);
    };
  }, [bumpIdle]);

  useEffect(() => {
    if (step !== "done") return;
    if (idleRef.current) clearTimeout(idleRef.current);
    const t = setTimeout(finish, DONE_MS);
    return () => clearTimeout(t);
  }, [step, finish]);

  // Focus the first control of each step.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (step === "details") nameRef.current?.focus();
      else panelRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [step, photo, cam]);

  const back = () => {
    if (step === "photo") setStep("details");
    else if (step === "review") setStep("photo");
    else finish();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    bumpIdle();
    if (e.key === "Escape") {
      e.preventDefault();
      finish();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const keyRef = useRef(onKeyDown);
  useEffect(() => {
    keyRef.current = onKeyDown;
  });
  useEffect(() => {
    // On the document so Escape and the focus trap work even when focus is on <body>.
    const h = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  const toPhoto = () => {
    if (!fullName.trim()) return setDetailsError("Enter your full name.");
    if (!phone.trim() && !email.trim()) return setDetailsError("Enter a phone number or an email.");
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setDetailsError("That email doesn't look right.");
    if (!plan) return setDetailsError("Choose a package.");
    setDetailsError(null);
    setStep("photo");
  };

  const takePhoto = () => {
    const v = videoRef.current;
    const url = v ? captureJpeg(v) : null;
    if (!url || decodedBytes(url) < MIN_BYTES) {
      setPhotoError("That photo didn't work. Try again.");
      return;
    }
    stopCamera();
    setPhoto(url);
  };

  const onFilePick = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);
    const url = await captureImageFile(file);
    if (!url || decodedBytes(url) < MIN_BYTES) {
      setPhotoError("That image could not be used. Pick a clearer JPEG or PNG photo.");
      return;
    }
    stopCamera();
    setPhoto(url);
  };

  const send = async () => {
    if (sendingRef.current || !consent || !photo || !plan) return;
    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    try {
      const res = await fetch("/api/kiosk/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          dateOfBirth: dateOfBirth.trim(),
          address: address.trim(),
          medicalConditions: medicalConditions.trim(),
          allergies: allergies.trim(),
          emergencyContactName: emergencyContactName.trim(),
          emergencyContactPhone: emergencyContactPhone.trim(),
          planInterest: plan,
          note: note.trim(),
          photo,
          consent: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; ticket?: number; error?: string };
      if (res.status === 201 && data.ok) {
        setTicket(typeof data.ticket === "number" ? data.ticket : null);
        setPhoto(null);
        setPhone("");
        setEmail("");
        setNote("");
        setStep("done");
        return;
      }
      if (res.status === 403 || res.status === 429) {
        setBlocking(data.error ?? "Sign-up isn't available right now. Please ask the front desk.");
        return;
      }
      setSendError(data.error ?? "Your sign-up didn't go through. Try again.");
    } catch {
      setSendError("Couldn't reach the server. Try again.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const firstName = fullName.trim().split(/\s+/)[0] ?? "";
  const stepIndex = step === "details" ? 1 : step === "photo" ? 2 : 3;

  return (
    <div
      ref={panelRef}
      className="ksu"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ksu-title"
      onPointerDown={bumpIdle}
      onInput={bumpIdle}
    >
      {blocking ? (
        <div className="ksu-center">
          <h2 id="ksu-title" className="ksu-title">Please ask the front desk</h2>
          <p className="ksu-block" role="alert">{blocking}</p>
          <button type="button" className="kiosk-submit ksu-wide" onClick={finish} data-autofocus>
            Back to check-in
          </button>
        </div>
      ) : step === "done" ? (
        <div className="ksu-center" role="status" aria-live="polite">
          <h2 id="ksu-title" className="ksu-done-title">
            Thanks{firstName ? `, ${firstName}` : ""}. Your request is with the front desk.
          </h2>
          {ticket !== null ? (
            <p className="ksu-ticket">
              <span>Ticket</span> #{ticket}
            </p>
          ) : null}
          <p className="ksu-muted">Please wait at the front desk.</p>
          <div className="kiosk-timer ksu-timer" aria-hidden="true">
            <span />
          </div>
          <button type="button" className="kiosk-submit ksu-wide" onClick={finish} data-autofocus>
            Done
          </button>
        </div>
      ) : (
        <div className="ksu-body">
          <header className="ksu-head">
            <button type="button" className="ksu-back" onClick={back}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 5l-7 7 7 7" />
              </svg>
              {step === "details" ? "Cancel" : "Back"}
            </button>
            <p className="ksu-step">Step {stepIndex} of 3</p>
          </header>

          {step === "details" ? (
            <form
              className="ksu-form"
              autoComplete="off"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                toPhoto();
              }}
            >
              <h2 id="ksu-title" className="ksu-title">Your details</h2>
              <label className="kiosk-field">
                <span className="kiosk-label">Full name</span>
                <input ref={nameRef} className="kiosk-input ksu-input" name="ksu-name" type="text" autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} enterKeyHint="next" maxLength={80} value={fullName} onChange={(e) => { setFullName(e.target.value); setDetailsError(null); }} />
              </label>
              <div className="ksu-pair">
                <label className="kiosk-field">
                  <span className="kiosk-label">Phone</span>
                  <input className="kiosk-input ksu-input" name="ksu-phone" type="tel" inputMode="tel" autoComplete="off" enterKeyHint="next" maxLength={20} value={phone} aria-describedby="ksu-contact-hint" onChange={(e) => { setPhone(e.target.value); setDetailsError(null); }} />
                </label>
                <label className="kiosk-field">
                  <span className="kiosk-label">Email</span>
                  <input className="kiosk-input ksu-input" name="ksu-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="next" maxLength={120} value={email} aria-describedby="ksu-contact-hint" onChange={(e) => { setEmail(e.target.value); setDetailsError(null); }} />
                </label>
              </div>
              <p id="ksu-contact-hint" className="ksu-hint">Phone or email, at least one.</p>
              <div className="kiosk-field">
                <span className="kiosk-label" id="ksu-plan-label">Package</span>
                <div className="ksu-plans" role="radiogroup" aria-labelledby="ksu-plan-label" style={{ flexWrap: "wrap" }}>
                  {PLAN_OPTIONS.map((p) => (
                    <button key={p.value} type="button" role="radio" aria-checked={plan === p.value} className="ksu-plan" onClick={() => { setPlan(p.value); setDetailsError(null); }}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ksu-pair">
                <label className="kiosk-field">
                  <span className="kiosk-label">Date of birth <span className="ksu-opt">(optional)</span></span>
                  <input className="kiosk-input ksu-input" name="ksu-dob" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
                </label>
                <label className="kiosk-field">
                  <span className="kiosk-label">Address <span className="ksu-opt">(optional)</span></span>
                  <input className="kiosk-input ksu-input" name="ksu-address" type="text" maxLength={260} autoComplete="off" value={address} onChange={(e) => setAddress(e.target.value)} />
                </label>
              </div>
              <div className="ksu-pair">
                <label className="kiosk-field">
                  <span className="kiosk-label">Emergency contact <span className="ksu-opt">(optional)</span></span>
                  <input className="kiosk-input ksu-input" name="ksu-em-name" type="text" maxLength={160} autoComplete="off" value={emergencyContactName} onChange={(e) => setEmergencyContactName(e.target.value)} />
                </label>
                <label className="kiosk-field">
                  <span className="kiosk-label">Emergency no. <span className="ksu-opt">(optional)</span></span>
                  <input className="kiosk-input ksu-input" name="ksu-em-phone" type="tel" inputMode="tel" maxLength={40} autoComplete="off" value={emergencyContactPhone} onChange={(e) => setEmergencyContactPhone(e.target.value)} />
                </label>
              </div>
              <div className="ksu-pair">
                <label className="kiosk-field">
                  <span className="kiosk-label">Medical conditions <span className="ksu-opt">(optional)</span></span>
                  <input className="kiosk-input ksu-input" name="ksu-med" type="text" maxLength={300} autoComplete="off" value={medicalConditions} onChange={(e) => setMedicalConditions(e.target.value)} />
                </label>
                <label className="kiosk-field">
                  <span className="kiosk-label">Allergies <span className="ksu-opt">(optional)</span></span>
                  <input className="kiosk-input ksu-input" name="ksu-allergies" type="text" maxLength={240} autoComplete="off" value={allergies} onChange={(e) => setAllergies(e.target.value)} />
                </label>
              </div>
              <label className="kiosk-field">
                <span className="kiosk-label">Anything we should know <span className="ksu-opt">(optional)</span></span>
                <textarea className="kiosk-input ksu-note" name="ksu-note" rows={2} maxLength={NOTE_MAX} autoComplete="off" value={note} onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))} />
              </label>
              <p className="kiosk-error ksu-error" role="alert">{detailsError ?? ""}</p>
              <button type="submit" className="kiosk-submit">Next: your photo</button>
            </form>
          ) : step === "photo" ? (
            <div className="ksu-form">
              <h2 id="ksu-title" className="ksu-title">Your photo</h2>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="user"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  void onFilePick(file);
                }}
              />
              {cam === "blocked" && !photo ? (
                <div className="ksu-camblock" role="alert">
                  <p>{CAMERA_MESSAGE}</p>
                  <p className="kiosk-error ksu-error">{photoError ?? ""}</p>
                  <div className="ksu-row">
                    <button type="button" className="kiosk-submit" onClick={() => fileInputRef.current?.click()} data-autofocus>Upload photo instead</button>
                    <button type="button" className="ksu-secondary" onClick={() => void startCamera()}>Retry camera</button>
                    <button type="button" className="ksu-secondary" onClick={finish}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="ksu-frame">
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo} alt="Your photo" className="ksu-media" />
                    ) : (
                      <video ref={videoRef} className="ksu-media ksu-mirror" playsInline muted autoPlay aria-label="Camera preview" />
                    )}
                    {!photo && cam === "starting" ? <p className="ksu-frame-note">Starting camera…</p> : null}
                  </div>
                  <p className="kiosk-error ksu-error" role="alert">{photoError ?? ""}</p>
                  {photo ? (
                    <div className="ksu-row">
                      <button type="button" className="ksu-secondary" onClick={() => setPhoto(null)}>Retake</button>
                      <button type="button" className="kiosk-submit" onClick={() => setStep("review")} data-autofocus>Use this photo</button>
                    </div>
                  ) : (
                    <button type="button" className="kiosk-submit" disabled={cam !== "live"} onClick={takePhoto} data-autofocus>Take photo</button>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="ksu-form">
              <h2 id="ksu-title" className="ksu-title">Review and send</h2>
              <div className="ksu-review">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="Your photo" className="ksu-thumb" />
                ) : null}
                <dl className="ksu-summary">
                  <dt>Name</dt><dd>{fullName.trim()}</dd>
                  {phone.trim() ? (<><dt>Phone</dt><dd className="ksu-num">{phone.trim()}</dd></>) : null}
                  {email.trim() ? (<><dt>Email</dt><dd>{email.trim()}</dd></>) : null}
                  <dt>Package</dt><dd>{plan ? planLabel(plan) : ""}</dd>
                  {dateOfBirth.trim() ? (<><dt>Date of birth</dt><dd className="ksu-num">{dateOfBirth.trim()}</dd></>) : null}
                  {address.trim() ? (<><dt>Address</dt><dd>{address.trim()}</dd></>) : null}
                  {(emergencyContactName.trim() || emergencyContactPhone.trim()) ? (
                    <><dt>Emergency</dt><dd>{[emergencyContactName.trim(), emergencyContactPhone.trim()].filter(Boolean).join(" · ")}</dd></>
                  ) : null}
                  {medicalConditions.trim() ? (<><dt>Medical</dt><dd>{medicalConditions.trim()}</dd></>) : null}
                  {allergies.trim() ? (<><dt>Allergies</dt><dd>{allergies.trim()}</dd></>) : null}
                  {note.trim() ? (<><dt>Note</dt><dd>{note.trim()}</dd></>) : null}
                </dl>
              </div>
              <label className="ksu-consent">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-autofocus />
                <span>{CONSENT_TEXT}</span>
              </label>
              <p className="kiosk-error ksu-error" role="alert">{sendError ?? ""}</p>
              <button type="button" className="kiosk-submit" disabled={!consent || sending || !photo} aria-busy={sending} onClick={() => void send()}>
                {sending ? "Sending…" : "Send to front desk"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
