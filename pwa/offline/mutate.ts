"use client";

import { qAdd } from "./idb";
import { refreshPending } from "./status";
import { flushQueue } from "./queue";

function uuid(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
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

const TIMEOUT_MS = 30_000;

// Friendly name for the "waiting to sync" / "couldn't sync" lists.
const LABELS: [RegExp, string][] = [
  [/^\/api\/inward\/batches\/[^/]+$/, "Batch update"],
  [/^\/api\/inward\/batches$/, "Register batch"],
  [/^\/api\/packing\/runs\/[^/]+$/, "Packing return"],
  [/^\/api\/packing\/runs$/, "Packing run"],
  [/^\/api\/hampers\/[^/]+\/qc$/, "Hamper QC"],
  [/^\/api\/hampers\/[^/]+\/resubmit$/, "Hamper resubmit"],
  [/^\/api\/hampers\/[^/]+$/, "Hamper update"],
  [/^\/api\/hampers$/, "Build hampers"],
  [/^\/api\/dispatch\/[^/]+$/, "Dispatch update"],
  [/^\/api\/dispatch$/, "Dispatch"],
  [/^\/api\/inventory\/manual\/[^/]+$/, "Remove manual entry"],
  [/^\/api\/inventory\/manual$/, "Manual stock entry"],
  [/^\/api\/rto\/[^/]+\/decide$/, "RTO decision"],
  [/^\/api\/rto\/[^/]+\/lines$/, "RTO product line"],
  [/^\/api\/rto\/[^/]+\/log$/, "RTO log"],
  [/^\/api\/rto\/[^/]+\/packaging$/, "RTO packaging"],
  [/^\/api\/rto\/[^/]+$/, "RTO update"],
  [/^\/api\/rto$/, "RTO case"],
  [/^\/api\/master\/flavour-codes/, "Flavour code"],
];

function labelFor(url: string): string {
  const path = url.split("?")[0];
  const hit = LABELS.find(([re]) => re.test(path));
  if (!hit) return path;
  // Append the record code (e.g. the batch number) when the URL carries one.
  const code = path.match(/^\/api\/(?:inward\/batches|packing\/runs|hampers|dispatch|rto)\/([^/]+)/)?.[1];
  return code ? `${hit[1]} · ${decodeURIComponent(code)}` : hit[1];
}

// Online: same contract as the old fetch helpers — resolves with `data`, throws
// Error(message) on a real failure. Offline / unreachable: saves to the queue and
// throws QueuedError. Every call carries a fresh Idempotency-Key, so if a request
// reached the server but the reply was lost, the replay is not applied twice.
export async function mutate<T = unknown>(url: string, opts: MutateOptions = {}): Promise<T> {
  const method = opts.method ?? "POST";
  const id = uuid();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Idempotency-Key": id,
  };
  const body = opts.body === undefined ? null : JSON.stringify(opts.body);

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body ?? undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // fetch couldn't reach the server (TypeError) or gave up waiting (timeout).
    const unreachable = e instanceof TypeError || (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError"));
    if (!unreachable) throw e;
    await qAdd({ id, url, method, headers, body, createdAt: Date.now(), label: opts.label ?? labelFor(url) });
    await refreshPending();
    void flushQueue();
    throw new QueuedError();
  }

  const json = await res.json().catch(() => ({}) as { ok?: boolean; data?: unknown; error?: string });
  if (res.ok && json.ok !== false) return json.data as T;
  // A real server response (including 4xx validation) — surface it, do not queue.
  throw new Error(typeof json.error === "string" ? json.error : `Failed (${res.status})`);
}

/** POST a JSON body. */
export function postJson<T = unknown>(url: string, body: unknown, label?: string): Promise<T> {
  return mutate<T>(url, { method: "POST", body, label });
}
/** PATCH a JSON body. */
export function patchJson<T = unknown>(url: string, body: unknown, label?: string): Promise<T> {
  return mutate<T>(url, { method: "PATCH", body, label });
}
/** DELETE a record. */
export function deleteJson<T = unknown>(url: string, label?: string): Promise<T> {
  return mutate<T>(url, { method: "DELETE", label });
}
