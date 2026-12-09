"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// Shared by every dashboard-style overview panel (AdminDashboard, OverviewPanel)
// so the count-up motion and reduced-motion handling stay in one place.

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

export function usePrefersReducedMotion() {
  // useSyncExternalStore keeps this out of an effect (lint: no setState in effect)
  // and gives a stable server snapshot of `false`.
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(REDUCED_QUERY);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

export function useCountUp(target: number, decimals = 0, duration = 850) {
  const [val, setVal] = useState(0);
  const reduced = usePrefersReducedMotion();
  const ref = useRef(0);
  useEffect(() => {
    // Always drive through rAF so the only setState happens inside the frame
    // callback, never synchronously in the effect body. Reduced motion just
    // collapses the duration, so the first frame lands on the target.
    const dur = reduced ? 0 : duration;
    const start = performance.now();
    const from = ref.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = dur <= 0 ? 1 : Math.min((now - start) / dur, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (target - from) * eased;
      setVal(next);
      ref.current = next;
      if (t < 1) raf = requestAnimationFrame(tick);
      else ref.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, reduced]);
  return decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString();
}
