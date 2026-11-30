"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import type { FlavourCode } from "@/lib/flavourCodes";

// The admin "codes" screen body: suggest a code for a new flavour (the app picks
// it), confirm or override suggestions, retire codes, and search the confirmed list.

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

export default function CodeManager({ codes }: { codes: FlavourCode[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");

  const suggested = codes.filter((c) => c.status === "suggested");
  const confirmed = codes.filter((c) => c.status === "confirmed");
  const retired = codes.filter((c) => c.status === "retired");

  const filteredConfirmed = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return confirmed;
    return confirmed.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.category ?? "").toLowerCase().includes(q),
    );
  }, [confirmed, search]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {/* Suggest a new flavour code */}
      <section className="card p-4">
        <h2 className="text-sm font-semibold">New flavour → suggest a code</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Enter the flavour and its line. The app picks a free 2-letter code; you
          confirm or override it below.
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            run(async () => {
              await api("/api/master/flavour-codes", "POST", { name, category });
              setName("");
              setCategory("");
            });
          }}
        >
          <input
            className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm"
            placeholder="Flavour name (e.g. Smoky BBQ Ragi Chips)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm"
            placeholder="Category / line (e.g. Ragi Chips)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
          >
            Suggest
          </button>
        </form>
      </section>

      {/* Pending suggestions */}
      {suggested.length > 0 && (
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Awaiting confirmation ({suggested.length})
          </h2>
          <ul className="mt-2 space-y-2">
            {suggested.map((c) => (
              <li key={c.code} className="card flex flex-wrap items-center gap-2 p-3">
                <input
                  className="w-16 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-1 text-center font-mono text-sm uppercase"
                  maxLength={2}
                  value={overrides[c.code] ?? c.code}
                  onChange={(e) =>
                    setOverrides((o) => ({ ...o, [c.code]: e.target.value.toUpperCase() }))
                  }
                />
                <span className="flex-1 text-sm">
                  {c.name}
                  {c.category && (
                    <span className="ml-1 text-[var(--text-muted)]">· {c.category}</span>
                  )}
                </span>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      api(`/api/master/flavour-codes/${c.code}`, "PATCH", {
                        action: "confirm",
                        overrideCode: overrides[c.code],
                      }),
                    )
                  }
                  className="rounded-lg bg-[var(--ok)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  Confirm
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(() => api(`/api/master/flavour-codes/${c.code}`, "PATCH", { action: "retire" }))
                  }
                  className="rounded-lg border border-[var(--panel-border)] px-3 py-1.5 text-xs text-[var(--text-muted)] disabled:opacity-50"
                >
                  Discard
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Confirmed codes */}
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Confirmed ({confirmed.length})
          </h2>
          <input
            className="w-40 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2 py-1 text-xs"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {filteredConfirmed.map((c) => (
            <div key={c.code} className="card flex items-center gap-2 px-3 py-2 text-sm">
              <span className="font-mono text-[var(--accent-soft-fg)]">{c.code}</span>
              <span className="flex-1 truncate">{c.name}</span>
              {c.category && (
                <span className="truncate text-xs text-[var(--text-muted)]">{c.category}</span>
              )}
            </div>
          ))}
        </div>
      </section>

      {retired.length > 0 && (
        <p className="text-xs text-[var(--text-muted)]">
          {retired.length} retired code{retired.length === 1 ? "" : "s"} (never reused):{" "}
          {retired.map((c) => c.code).join(", ")}
        </p>
      )}
    </div>
  );
}
