"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Notification {
  id: number;
  created_at: string;
  type: string;
  title: string;
  body: string | null;
  entity_id: string | null;
  read_at: string | null;
}

export default function NotificationBell() {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json.ok) {
        setItems(json.data.items);
        setUnread(json.data.unread);
      }
    } catch {
      /* ignore polling errors */
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  // Close the dropdown on an outside click.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  async function markAll() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => {});
    load();
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
        className="relative flex h-7 w-7 items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)]"
        aria-label="Notifications"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5 2 6H4c.5-1 2-2 2-6zM9.5 19a2.5 2.5 0 0 0 5 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold text-[var(--accent-fg)]">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-20 w-72 overflow-hidden rounded-xl border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-lg">
          <div className="flex items-center justify-between border-b border-[var(--panel-border)] px-3 py-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Notifications
            </span>
            {unread > 0 && (
              <button onClick={markAll} className="text-xs text-[var(--accent)] hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">Nothing yet.</p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={`flex gap-2 px-3 py-2.5 text-sm ${
                    n.read_at ? "" : "bg-[var(--accent-soft-bg)]"
                  }`}
                >
                  <span
                    className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                      n.read_at ? "bg-transparent" : "bg-[var(--accent)]"
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="font-medium">{n.title}</span>
                    {n.body && <span className="block text-xs text-[var(--text-secondary)]">{n.body}</span>}
                    <time className="block text-[10px] text-[var(--text-muted)]">
                      {new Date(n.created_at).toLocaleString()}
                    </time>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
