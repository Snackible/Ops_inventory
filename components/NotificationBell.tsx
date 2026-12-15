"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellSimpleSlash } from "@phosphor-icons/react";
import { currentPushSubscription, disablePush, enablePush, pushUnavailableReason } from "@/pwa/push";
import { notificationUrl } from "@/lib/notificationLinks";

interface Notification {
  id: number;
  created_at: string;
  type: string;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
}

export default function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // How far to nudge the panel right so it never runs off the left edge of the
  // screen — see the useLayoutEffect below. 0 until measured.
  const [shiftX, setShiftX] = useState(0);

  // Device capability is static, so it's computed once up front rather than in
  // an effect — only the "is this device already subscribed?" check is really
  // async, and that's the only part the effect below needs to do.
  const [pushReason, setPushReason] = useState<string | null>(() => pushUnavailableReason());
  const [pushState, setPushState] = useState<"unsupported" | "off" | "on" | "busy">(() =>
    pushUnavailableReason() ? "unsupported" : "off",
  );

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

  // Whether this device is already subscribed is the one thing that genuinely
  // needs an async check — capability was already decided above.
  useEffect(() => {
    if (pushReason) return;
    currentPushSubscription()
      .then((sub) => setPushState(sub ? "on" : "off"))
      .catch(() => setPushState("off"));
    // Runs once on mount; pushReason is static for the component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close the dropdown on an outside click.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  // The panel is anchored `right-0` to the bell's own tiny wrapper, which sits
  // well left of the screen's right edge (username/role/sign-out follow it in
  // the header). At 18rem wide that overflows off the left edge of a phone
  // screen — this clamps it back on screen right after it mounts, before paint.
  useLayoutEffect(() => {
    const el = panelRef.current;
    // Nothing to measure while closed (unmounted) — leave the last value; it's
    // inert and gets overwritten before the panel is next shown anyway.
    if (!open || !el) return;
    const margin = 12;
    const rect = el.getBoundingClientRect();
    let shift = 0;
    if (rect.left < margin) {
      shift = margin - rect.left;
    } else if (rect.right + shift > window.innerWidth - margin) {
      shift = Math.min(shift, window.innerWidth - margin - rect.right);
    }
    setShiftX(shift);
  }, [open]);

  async function markAll() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => {});
    load();
  }

  function openNotification(n: Notification) {
    setOpen(false);
    if (!n.read_at) {
      setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, read_at: new Date().toISOString() } : i)));
      setUnread((u) => Math.max(0, u - 1));
      fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [n.id] }),
      }).catch(() => {});
    }
    router.push(notificationUrl(n.entity_type, n.entity_id));
  }

  async function togglePush() {
    if (pushState === "on") {
      setPushState("busy");
      await disablePush();
      setPushState("off");
      return;
    }
    setPushState("busy");
    try {
      await enablePush();
      setPushState("on");
    } catch (e) {
      setPushReason(e instanceof Error ? e.message : "Could not enable notifications");
      setPushState("off");
    }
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
        <Bell size={19} weight={unread > 0 ? "fill" : "regular"} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold text-[var(--accent-fg)]">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          style={{ transform: shiftX ? `translateX(${shiftX}px)` : undefined }}
          className="absolute right-0 top-9 z-20 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border-2 border-[var(--panel-border-strong)] bg-[var(--panel-bg)] shadow-2xl ring-1 ring-black/60"
        >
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
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openNotification(n)}
                  className={`flex w-full gap-2 px-3 py-2.5 text-left text-sm hover:bg-[var(--panel-border)]/40 ${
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
                </button>
              ))
            )}
          </div>
          <div className="rounded-b-xl border-t border-[var(--panel-border)] bg-[var(--accent-soft-bg)] px-3 py-2">
            {pushState === "unsupported" ? (
              <p className="text-[11px] text-[var(--text-muted)]">{pushReason}</p>
            ) : (
              <button
                onClick={togglePush}
                disabled={pushState === "busy"}
                className="flex w-full items-center justify-between text-xs text-[var(--text-secondary)]"
              >
                <span className="flex items-center gap-1.5">
                  {pushState === "on" ? <Bell size={13} /> : <BellSimpleSlash size={13} />}
                  Push notifications on this device
                </span>
                <span
                  className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${
                    pushState === "on" ? "bg-[var(--accent)]" : "bg-[var(--panel-border-strong)]"
                  }`}
                >
                  <span
                    className={`absolute left-0 top-0.5 h-3 w-3 rounded-full bg-white transition-transform ${
                      pushState === "on" ? "translate-x-3.5" : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>
            )}
            {pushReason && pushState !== "unsupported" && (
              <p className="mt-1 text-[11px] text-[var(--danger)]">{pushReason}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
