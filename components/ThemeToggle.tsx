"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "@phosphor-icons/react";

const THEME_KEY = "theme";
const THEME_EVENT = "theme-change";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener(THEME_EVENT, onChange);
  return () => {
    observer.disconnect();
    window.removeEventListener(THEME_EVENT, onChange);
  };
}
function getIsDark() {
  return document.documentElement.classList.contains("dark");
}

// The dark palette already lives in globals.css (.dark) and layout.tsx applies
// it before paint from localStorage/system preference — this button is the
// only piece that was missing: flip the class live and remember the choice.
// A MutationObserver-backed external store (not setState-in-effect) keeps
// this in sync with the DOM class exactly the way AdminDashboard's
// usePrefersReducedMotion tracks matchMedia.
export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getIsDark, () => false);

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* no-op */
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      className="flex h-8 w-8 items-center justify-center rounded-[9px] text-[var(--text-muted)] transition-colors hover:bg-[var(--app-bg-tint)] hover:text-[var(--text-primary)]"
    >
      {dark ? <Sun size={16} weight="duotone" /> : <Moon size={16} weight="duotone" />}
    </button>
  );
}
