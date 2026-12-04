"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { fetchJSON } from "@/lib/clientFetch";

// The admin Activity log: every event any module has appended, filterable by
// date and type, with the full payload visible per row (not just a label).
//
// Fetches client-side (lib/clientFetch retries transient drops on its own) so a
// flaky floor connection doesn't have to mean a failed page load: a refresh that
// fails leaves the last-loaded rows on screen with a "couldn't refresh" notice
// and a Retry button, instead of blanking the page.

export interface EventRow {
  id: number;
  ts: string;
  type: string;
  module: string;
  actor: string | null;
  entity_type: string | null;
  entity_id: string | null;
  payload: unknown;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

const field = "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";

export default function ActivityLog({ allTypes }: { allTypes: string[] }) {
  const [from, setFrom] = useState(daysAgoStr(7));
  const [to, setTo] = useState(todayStr());
  const [type, setType] = useState("");
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = useCallback(async (f: string, t: string, ty: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from: f, to: `${t}T23:59:59.999`, limit: "500" });
      if (ty) params.set("type", ty);
      const data = await fetchJSON<{ events: EventRow[] }>(`/api/events?${params}`);
      setEvents(data.events);
      setLoadedAt(new Date());
    } catch (e) {
      // Leave whatever `events` already holds on screen — a failed refresh
      // shouldn't blank out data the person already successfully loaded.
      setError(e instanceof Error ? e.message : "Couldn't reach the server");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(from, to, type);
    // Only on mount — filter changes go through the Filter button below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load(from, to, type);
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">From</span>
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">To</span>
          <input type="date" value={to} max={todayStr()} onChange={(e) => setTo(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value)} className={field}>
            <option value="">All types</option>
            {allTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
        >
          {loading ? "Loading…" : "Filter"}
        </button>
      </form>

      {error && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          <span>
            {error}
            {events && loadedAt && " — showing the last loaded data."}
          </span>
          <button
            type="button"
            onClick={() => load(from, to, type)}
            className="shrink-0 rounded-md border border-[var(--danger)] px-2 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {loading && events === null ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">Loading…</p>
      ) : events === null ? null : events.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">No events in this range.</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--panel-border)]">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Module</th>
                  <th className="px-3 py-2 font-medium">Actor</th>
                  <th className="px-3 py-2 font-medium">Entity</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <Fragment key={e.id}>
                    <tr
                      onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                      className="cursor-pointer border-t border-[var(--panel-border)] align-top hover:bg-[var(--app-bg-tint)]"
                    >
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-[var(--text-muted)]">
                        {new Date(e.ts).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{e.type}</td>
                      <td className="px-3 py-2 text-xs text-[var(--text-muted)]">{e.module}</td>
                      <td className="px-3 py-2 text-xs">{e.actor ?? "—"}</td>
                      <td className="px-3 py-2 text-xs text-[var(--text-muted)]">
                        {e.entity_type ? `${e.entity_type} · ${e.entity_id ?? ""}` : "—"}
                      </td>
                    </tr>
                    {expanded === e.id && (
                      <tr className="border-t border-[var(--panel-border)] bg-[var(--app-bg-tint)]">
                        <td colSpan={5} className="px-3 py-2">
                          <pre className="overflow-x-auto whitespace-pre-wrap break-all text-[11px] text-[var(--text-secondary)]">
                            {JSON.stringify(e, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            {events.length} event{events.length === 1 ? "" : "s"}
            {loadedAt && ` · as of ${loadedAt.toLocaleTimeString()}`}
            {events.length === 500 && " · narrow the range or type for more"}
          </p>
        </>
      )}
    </div>
  );
}
