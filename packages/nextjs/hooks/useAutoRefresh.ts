"use client";

import { useEffect, useRef } from "react";

export const REFRESH_EVENT = "trustlend:refresh";

/**
 * Re-runs `load` every `ms`, when the tab regains focus, and whenever something in the app
 * announces a change (a new notification arrives, a payment completes).
 * Pauses while the tab is hidden so idle tabs don't hit the API.
 */
export function useAutoRefresh(load: () => unknown, ms = 15_000) {
  const ref = useRef(load);
  useEffect(() => {
    ref.current = load;
  }, [load]);

  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const t = setInterval(run, ms);
    window.addEventListener("focus", run);
    window.addEventListener(REFRESH_EVENT, run);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", run);
      window.removeEventListener(REFRESH_EVENT, run);
    };
  }, [ms]);
}

export const announceRefresh = () => window.dispatchEvent(new Event(REFRESH_EVENT));
