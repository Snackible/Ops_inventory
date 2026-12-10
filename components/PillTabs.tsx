"use client";

import { useState, type ReactNode } from "react";

// Generic pill-switch tabs — every tab's content is server-rendered up front
// (passed in as children), this just toggles which one shows, so switching
// tabs never re-fetches. Same look as the admin dashboard's Overview/Classic
// toggle.
export default function PillTabs({ tabs }: { tabs: { key: string; label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.key);

  return (
    <div>
      <div className="inline-flex items-center gap-0.5 rounded-full bg-[var(--app-bg-tint)] p-0.5">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActive(t.key)}
            aria-pressed={active === t.key}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              active === t.key
                ? "bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} className={active === t.key ? "mt-4 block" : "hidden"}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
