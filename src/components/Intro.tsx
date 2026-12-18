"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { TohldaLogo } from "./Logo";

const KEY = "tohlda-gym:intro-seen";

const noop = () => () => {};

// Plays once per sign-in: GymApp's sign-out clears both flags. sessionStorage is a second guard so a
// reload in the same browser session never replays it.
// Inline script: runs while the HTML is parsed, before first paint, so repeat visits never see the stage
// and first visits never see the app underneath. React leaves the added class alone on hydrate.
const DECIDE = `(function(){var s=document.currentScript&&document.currentScript.parentNode;if(!s)return;s.setAttribute('data-decided','');try{if(localStorage.getItem('${KEY}')||sessionStorage.getItem('${KEY}'))return;localStorage.setItem('${KEY}','1');sessionStorage.setItem('${KEY}','1');if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;s.classList.add('is-playing');}catch(e){}})();`;

function decide(stage: HTMLElement) {
  if (stage.hasAttribute("data-decided")) return;
  stage.setAttribute("data-decided", "");
  try {
    if (localStorage.getItem(KEY) || sessionStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, "1");
    sessionStorage.setItem(KEY, "1");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    stage.classList.add("is-playing");
  } catch {}
}

export function Intro() {
  const ref = useRef<HTMLDivElement>(null);
  // True only for the server render and hydration, so the script ships in HTML
  // but is never created on a client render (where it would not run anyway).
  const inHtml = useSyncExternalStore(noop, () => false, () => true);

  useLayoutEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    // Client navigation (no inline script ran): decide before paint.
    decide(stage);
    if (!stage.classList.contains("is-playing")) return;
    const events = ["pointerdown", "keydown", "wheel"] as const;
    let focusTimer = 0;
    const end = () => {
      cleanup();
      stage.classList.remove("is-playing");
      focusTimer = window.setTimeout(() => {
        document.getElementById("quick-checkin-input")?.focus({ preventScroll: true });
      }, 120);
    };
    const timer = window.setTimeout(end, 1900);
    function cleanup() {
      window.clearTimeout(timer);
      events.forEach((type) => window.removeEventListener(type, end, true));
    }
    events.forEach((type) => window.addEventListener(type, end, { capture: true, passive: true }));
    return () => {
      cleanup();
      window.clearTimeout(focusTimer);
    };
  }, []);

  return (
    <div ref={ref} className="intro-stage" aria-hidden="true" suppressHydrationWarning>
      <TohldaLogo className="intro-logo" masked />
      {inHtml && <script dangerouslySetInnerHTML={{ __html: DECIDE }} />}
    </div>
  );
}
