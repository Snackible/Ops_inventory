# Phase 3 — Durable offline write queue + idempotency

Goal: a write made while offline (or during a network blip) is **saved to disk**,
shown as "pending", and **sent automatically when the connection returns** —
without ever applying twice.

This phase has two halves that must both be done:
- **Server** (§A): detect and ignore replayed writes (idempotency). Without this,
  a retried POST can double-apply.
- **Client** (§B): a durable IndexedDB queue + a `mutate()` wrapper the forms use.

Prerequisites: Phases 1–2 merged. Read `PLAN.md §6` open decisions first.

> Mental model: when online, `mutate()` behaves exactly like today's `fetch` —
> returns data, throws on a real error. When the network is unreachable, it saves
> the request and throws a special `QueuedError` the form treats as "saved, will
> sync." Each saved request carries a unique `Idempotency-Key`; the server
> remembers keys it has already processed and replays the stored result instead of
> running the write again.

---

# §A — Server: idempotency

## A1 — Migration

Create **`db/migrations/0018_idempotency_keys.sql`**:

```sql
-- Remembers the result of each mutating request that carried an Idempotency-Key,
-- so a replay (after an offline queue flush) returns the first result instead of
-- running the write a second time.
create table if not exists idempotency_keys (
  key text primary key,
  method text not null,
  path text not null,
  status integer not null,
  response jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists idempotency_keys_created_at_idx on idempotency_keys (created_at);
```

Apply it:

```powershell
npm run db:migrate
```

Expected output includes `+ applied 0018_idempotency_keys.sql`.

## A2 — Server helper

Create **`lib/idempotency.ts`**:

```ts
import { NextResponse } from "next/server";
import { getDb } from "./db";

// Wrap a mutating route's work. If the request has no Idempotency-Key, runs the
// handler normally (the online path — unchanged). If it has one we've seen, we
// return the stored result without re-running. If it's new, we run it and, on a
// 2xx, remember the result keyed by that id.
export async function withIdempotency(
  req: Request,
  handler: () => Promise<NextResponse> | NextResponse,
): Promise<NextResponse> {
  const key = req.headers.get("Idempotency-Key");
  if (!key) return await handler();

  const sql = getDb();
  const seen = (await sql`
    select status, response from idempotency_keys where key = ${key}
  `) as { status: number; response: unknown }[];
  if (seen.length > 0) {
    return NextResponse.json(seen[0].response, { status: seen[0].status });
  }

  const res = await handler();

  // Only remember replayable successes. 4xx/5xx are not stored so a later,
  // corrected retry can still go through.
  if (res.status >= 200 && res.status < 300) {
    const body = await res.clone().json().catch(() => null);
    if (body !== null) {
      try {
        await sql`
          insert into idempotency_keys (key, method, path, status, response)
          values (${key}, ${req.method}, ${new URL(req.url).pathname}, ${res.status},
            ${JSON.stringify(body)}::jsonb)
          on conflict (key) do nothing
        `;
      } catch {
        // A concurrent insert won the race — safe to ignore.
      }
    }
  }
  return res;
}
```

## A3 — Apply it to each mutating route

For every route in the table below, wrap the existing handler body with
`withIdempotency(req, ...)` **inside** the existing `route(...)` call. The change
per route is mechanical.

**Before** (example, `app/api/inventory/manual/route.ts` POST):

```ts
export async function POST(req: Request) {
  return route(async () => {
    const user = await getSessionUser();
    // ... existing body ...
    return ok({ entries }, 201);
  });
}
```

**After**:

```ts
import { withIdempotency } from "@/lib/idempotency"; // add with the other imports

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    // ... existing body UNCHANGED ...
    return ok({ entries }, 201);
  }));
}
```

Only the wrapper line and the import change. The handler body stays exactly as it
was. Do this for the **user-facing mutations** (skip auth + notifications —
those need live responses and must not be queued):

| File | Methods to wrap |
|---|---|
| `app/api/inward/batches/route.ts` | POST |
| `app/api/inward/batches/[code]/route.ts` | PATCH |
| `app/api/packing/runs/route.ts` | POST |
| `app/api/packing/runs/[code]/route.ts` | PATCH |
| `app/api/hampers/route.ts` | POST |
| `app/api/hampers/[code]/route.ts` | PATCH/DELETE (whichever exist) |
| `app/api/hampers/[code]/qc/route.ts` | POST |
| `app/api/hampers/[code]/resubmit/route.ts` | POST |
| `app/api/dispatch/route.ts` | POST |
| `app/api/dispatch/[code]/route.ts` | PATCH/DELETE (whichever exist) |
| `app/api/inventory/manual/route.ts` | POST |
| `app/api/inventory/manual/[id]/route.ts` | DELETE |
| `app/api/rto/route.ts` | POST |
| `app/api/rto/[code]/route.ts` | PATCH/DELETE (whichever exist) |
| `app/api/rto/[code]/decide/route.ts` | POST |
| `app/api/rto/[code]/lines/route.ts` | POST |
| `app/api/rto/[code]/log/route.ts` | POST |
| `app/api/rto/[code]/packaging/route.ts` | POST |
| `app/api/master/flavour-codes/route.ts` | POST |
| `app/api/master/flavour-codes/[code]/route.ts` | PATCH/DELETE (whichever exist) |

**Do NOT wrap:** `app/api/auth/*`, `app/api/notifications/route.ts`,
`app/api/photos/route.ts` (handled separately in §B5), `app/api/sync/route.ts`,
`app/api/events/route.ts`, `app/api/vendors/route.ts` (unless the user asks).

After wrapping, run `npx tsc --noEmit` — it must stay clean.

---

# §B — Client: durable queue

## B1 — Install the IndexedDB helper dependency

```powershell
npm install idb
```

## B2 — IndexedDB store

Create **`pwa/offline/idb.ts`**:

```ts
import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface QueuedRequest {
  id: string; // = the Idempotency-Key, also the primary key
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null; // JSON string, or null
  createdAt: number;
  label: string; // shown in the pending UI
}

interface OpsDB extends DBSchema {
  queue: { key: string; value: QueuedRequest };
}

let dbp: Promise<IDBPDatabase<OpsDB>> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB<OpsDB>("ops-inventory", 1, {
      upgrade(d) {
        d.createObjectStore("queue", { keyPath: "id" });
      },
    });
  }
  return dbp;
}

export async function qAdd(r: QueuedRequest) {
  await (await db()).put("queue", r);
}
export async function qAll(): Promise<QueuedRequest[]> {
  return (await db()).getAll("queue");
}
export async function qDel(id: string) {
  await (await db()).delete("queue", id);
}
export async function qCount(): Promise<number> {
  return (await db()).count("queue");
}
```

## B3 — Pending-count store (for the UI)

Create **`pwa/offline/status.ts`**:

```ts
"use client";

import { useSyncExternalStore } from "react";
import { qCount } from "./idb";

let pending = 0;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

export async function refreshPending() {
  pending = await qCount();
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
function getSnapshot() {
  return pending;
}

export function usePendingCount() {
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}
```

## B4 — The queue + flush

Create **`pwa/offline/queue.ts`**:

```ts
"use client";

import { qAll, qDel } from "./idb";
import { refreshPending } from "./status";

let flushing = false;

// Send saved requests oldest-first. Stops (and keeps the item) on anything that
// might succeed later; drops items that permanently failed or clearly succeeded.
export async function flushQueue(): Promise<void> {
  if (flushing || typeof navigator === "undefined" || !navigator.onLine) return;
  flushing = true;
  try {
    const items = (await qAll()).sort((a, b) => a.createdAt - b.createdAt);
    for (const item of items) {
      try {
        const res = await fetch(item.url, {
          method: item.method,
          headers: item.headers,
          body: item.body ?? undefined,
        });
        if (res.status === 401) break; // session expired — re-login then re-flush
        const json = await res.json().catch(() => ({}));
        const succeeded = res.ok && json.ok !== false;
        const permanent4xx = res.status >= 400 && res.status < 500 && res.status !== 401;
        if (succeeded || permanent4xx) {
          // Success (idempotent replay returns the stored result), or a 4xx that
          // won't improve on retry (bad input). Either way, stop holding it.
          if (permanent4xx && !succeeded) {
            console.warn("[queue] dropping permanently-failed item", item.label, json.error);
          }
          await qDel(item.id);
        } else {
          break; // 5xx / transient — try again on the next flush
        }
      } catch {
        break; // network died mid-flush — the 'online' event will retry
      }
    }
  } finally {
    flushing = false;
    await refreshPending();
  }
}

export function startQueueAutoFlush() {
  window.addEventListener("online", () => void flushQueue());
  setInterval(() => {
    if (navigator.onLine) void flushQueue();
  }, 30_000);
  void flushQueue();
}
```

> Note on permanent 4xx: a queued write rejected as bad input is dropped with a
> console warning. If the user needs these surfaced in the UI, that's a documented
> enhancement (add a `failed` store and a review screen) — out of scope for v1.

## B5 — The `mutate()` wrapper (what forms call)

Create **`pwa/offline/mutate.ts`**:

```ts
"use client";

import { qAdd } from "./idb";
import { refreshPending } from "./status";
import { flushQueue } from "./queue";

function uuid(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Thrown when a request was saved to the offline queue instead of sent now.
// Callers should treat this as a soft success ("saved — will sync").
export class QueuedError extends Error {
  readonly queued = true;
  constructor() {
    super("Saved offline — will sync when you're back online.");
    this.name = "QueuedError";
  }
}

export interface MutateOptions {
  method?: "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown; // JSON-serialized
  label?: string; // for the pending UI
}

// Online: same contract as the old fetch helpers — resolves with `data`, throws
// Error(message) on a real failure. Offline / unreachable: saves to the queue and
// throws QueuedError.
export async function mutate<T = unknown>(url: string, opts: MutateOptions = {}): Promise<T> {
  const method = opts.method ?? "POST";
  const id = uuid();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Idempotency-Key": id,
  };
  const body = opts.body === undefined ? null : JSON.stringify(opts.body);

  try {
    const res = await fetch(url, { method, headers, body: body ?? undefined });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.ok !== false) return json.data as T;
    // A real server response (including 4xx validation) — surface, do not queue.
    throw new Error(typeof json.error === "string" ? json.error : `Failed (${res.status})`);
  } catch (e) {
    const networkDown = e instanceof TypeError; // fetch couldn't reach the server
    if (networkDown) {
      await qAdd({ id, url, method, headers, body, createdAt: Date.now(), label: opts.label ?? url });
      await refreshPending();
      void flushQueue();
      throw new QueuedError();
    }
    throw e; // genuine server / validation error — let the form show it
  }
}
```

## B6 — Start the queue + show the badge

Create **`pwa/components/PendingSyncBadge.tsx`**:

```tsx
"use client";

import { useEffect } from "react";
import { usePendingCount } from "@/pwa/offline/status";
import { refreshPending } from "@/pwa/offline/status";
import { startQueueAutoFlush } from "@/pwa/offline/queue";

export default function PendingSyncBadge() {
  const n = usePendingCount();
  useEffect(() => {
    void refreshPending();
    startQueueAutoFlush();
  }, []);
  if (!n) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-40 bg-[var(--accent-soft-bg)] px-3 py-1.5 text-center text-xs font-medium text-[var(--accent-soft-fg)]">
      {n} change{n > 1 ? "s" : ""} waiting to sync…
    </div>
  );
}
```

Mount it in **`app/layout.tsx`** inside `<body>` (near `OfflineBanner`):

```ts
import PendingSyncBadge from "@/pwa/components/PendingSyncBadge";
```
```tsx
<PendingSyncBadge />
<OfflineBanner />
<InstallPrompt />
{children}
```

## B7 — Convert the forms to use `mutate()`

Each write-making client component currently has a local `post()`/`fetch`. Replace
the network call with `mutate()` and treat `QueuedError` as a soft success.

**Template — `components/ManualEntryForm.tsx`:**

Remove the local `post()` helper (lines defining `async function post(...)`) and
import `mutate` instead. At the top with the other imports:

```ts
import { mutate, QueuedError } from "@/pwa/offline/mutate";
```

In the submit handler, replace the `await post("/api/inventory/manual", {...})`
call and its success/error handling with:

```ts
try {
  await mutate("/api/inventory/manual", {
    method: "POST",
    body: { entryDate, reason, lines: /* existing mapped lines */ },
    label: "Manual stock entry",
  });
  setDone("Saved.");
  // ...existing reset/refresh...
} catch (err) {
  if (err instanceof QueuedError) {
    setDone("Saved — will sync when you're back online.");
    // ...existing reset/refresh (the entry is safely queued)...
  } else {
    setError(err instanceof Error ? err.message : "Could not save.");
  }
}
```

Apply the same three-part change (import, call `mutate`, catch `QueuedError`) to
each of these, using the endpoint/method from §A3:

- `components/InwardForm.tsx` → `POST /api/inward/batches`
- `components/PendingBatches.tsx` → `PATCH /api/inward/batches/{code}`
- `components/DecidedBatches.tsx` → `PATCH /api/inward/batches/{code}` (photo)
- `components/PackForm.tsx` → `POST /api/packing/runs`
- `components/PackReturns.tsx` → `PATCH /api/packing/runs/{code}`
- `components/HamperForm.tsx` → `POST /api/hampers`
- `components/DispatchForm.tsx` → `POST /api/dispatch`
- `components/ManualEntryLog.tsx` → `DELETE /api/inventory/manual/{id}`
- `components/CodeManager.tsx` → flavour-code POST/PATCH/DELETE
- `components/AdminEditEntries.tsx` → its edit endpoints
- the RTO forms (case create, decide, lines, log, packaging)

**Leave `NotificationBell.tsx`, `LoginForm.tsx`, `LogoutButton.tsx` on plain
`fetch`** — those must not be queued.

## B8 — Photos (optional but recommended)

`POST /api/photos` sends multipart `FormData`, not JSON, so it can't ride the JSON
queue as-is. Two options:

- **v1 (simplest):** don't queue photos. If offline, the photo upload fails; the
  batch decision itself is still queued. The user re-adds the photo when online
  (the app already supports adding a photo to a decided batch later). Document
  this to the user.
- **Full:** extend the queue to store the file as a base64 string with a
  `kind: "multipart"` flag; on flush, rebuild `FormData` from the base64 and send.
  Only build this if the user needs offline photo capture.

Pick v1 unless told otherwise.

---

## Verify (both halves)

```powershell
npx tsc --noEmit
npx eslint lib/idempotency.ts pwa/offline/*.ts pwa/components/PendingSyncBadge.tsx <every route + component you edited>
npm run build
npm run dev
```

Manual tests in the browser (DevTools → Network → Offline toggle):

1. **Online unchanged:** submit a manual entry online → it saves exactly as
   before, no badge.
2. **Offline queue:** go Offline, submit a manual entry → form says "Saved — will
   sync", the top badge shows "1 change waiting to sync".
3. **Flush:** go back Online → within ~30s (or instantly on the `online` event)
   the badge clears and the entry appears in the data (check the Recent list / DB).
4. **No duplicates:** this is the critical one. Submit offline, go online, let it
   flush, then in DevTools → Application → Service Workers is irrelevant here —
   instead confirm the DB has exactly **one** new row (query
   `manual_inventory_entries`), not two. Also confirm `idempotency_keys` has one
   row for that key.
5. **Replay safety:** in DevTools console, re-POST the same body with the same
   `Idempotency-Key` header → the server returns the stored result and the DB
   does not gain a second row.
6. **Session expiry:** (optional) clear the auth cookie while an item is queued,
   trigger a flush → it stops at 401, item stays queued; re-login → next flush
   sends it.

## Acceptance checklist

- [ ] `0018_idempotency_keys.sql` applied; `idempotency_keys` table exists.
- [ ] Every §A3 route wrapped with `withIdempotency`; `tsc` clean.
- [ ] Offline submit → saved + "pending" badge; online submit → unchanged.
- [ ] Reconnect flushes the queue automatically.
- [ ] **A replayed write creates exactly one DB row (no duplicates).**
- [ ] 401 during flush pauses, doesn't lose the item.
- [ ] `tsc`, `eslint`, `build` all clean.
- [ ] Full existing flow still works online in a normal browser (no regressions).

## Commit (do not push unless asked)

Two commits are cleanest: one for §A (server idempotency + migration), one for §B
(client queue + form conversions). Use the `Co-Authored-By` trailer from
`git log -1`. Bump `package.json` version + add a `CHANGELOG.md` entry in the
second commit (follow the existing changelog format).
