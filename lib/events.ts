// The event log — the backbone M0 gives every other module.
//
// Modules do NOT call each other directly. When something happens, the owning
// module appends an event here; M7 (Notifications) reads the log and decides who
// to notify, and M8 (Admin views) reads it for history. Changing the notification
// rules never touches the module that emitted the event.
//
// Events are append-only. Never update or delete a row.

import { after } from "next/server";
import { getDb } from "./db";
import { notifyEventNow } from "./notifications";

// Known event types emitted across the app (from PLAN.md section 5). The column
// is free text, so a module may add its own — keep the `area.verb` shape.
export const EVENT_TYPES = {
  AUTH_LOGIN: "auth.login",
  AUTH_LOGIN_FAILED: "auth.login_failed",
  AUTH_LOGOUT: "auth.logout",
  AUTH_REGISTERED: "auth.registered",
  AUTH_PASSWORD_RESET: "auth.password_reset",
  VENDOR_CREATED: "vendor.created",
  PACKING_CHECKED_OUT: "packing.checked_out",
  INWARD_REGISTERED: "inward.registered",
  INWARD_ACCEPTED: "inward.accepted",
  INWARD_HELD: "inward.held",
  INWARD_REJECTED: "inward.rejected",
  INWARD_DELETED: "inward.deleted",
  ARRIVAL_PENDING: "arrival.pending",
  PACKING_COMPLETED: "packing.completed",
  PACKING_LOSS_FLAGGED: "packing.loss_flagged",
  PACKING_FIFO_SKIPPED: "packing.fifo_skipped",
  HAMPER_SUBMITTED: "hamper.submitted",
  QC_APPROVED: "qc.approved",
  QC_REJECTED: "qc.rejected",
  DISPATCH_LOGGED: "dispatch.logged",
  RTO_ACCEPTED: "rto.accepted",
  RTO_CLOSED: "rto.closed",
} as const;

export type KnownEventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export interface LogEventInput {
  /** `area.verb`, e.g. "inward.accepted". Use EVENT_TYPES where one fits. */
  type: string;
  /** Which module emitted it: "m3", "m4", "m5"… Helps tracing and debugging. */
  module: string;
  /** Username who caused it, or null for system events. */
  actor?: string | null;
  /** What the event is about: "batch", "hamper", "dispatch"… */
  entityType?: string | null;
  /** Business id of that thing: a batch code, hamper id, etc. */
  entityId?: string | null;
  /** Anything else a notification or admin view needs. Stored as JSONB. */
  payload?: unknown;
}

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

/** Append one event. Returns its id. */
export async function logEvent(e: LogEventInput): Promise<number> {
  const sql = getDb();
  const rows = (await sql`
    insert into events (type, module, actor, entity_type, entity_id, payload)
    values (
      ${e.type}, ${e.module}, ${e.actor ?? null},
      ${e.entityType ?? null}, ${e.entityId ?? null},
      ${JSON.stringify(e.payload ?? null)}::jsonb
    )
    returning id
  `) as { id: number }[];
  const id = rows[0].id;

  // Notify (in-app + push) right away rather than waiting for the next bell
  // poll or cursor catch-up. after() defers this past the response, so it
  // never adds latency to whatever action just logged this event.
  const row = {
    id,
    type: e.type,
    actor: e.actor ?? null,
    entity_type: e.entityType ?? null,
    entity_id: e.entityId ?? null,
    payload: (e.payload as Record<string, unknown> | null) ?? null,
  };
  try {
    after(() => notifyEventNow(row));
  } catch {
    // after() needs an active request scope — e.g. a script calling logEvent
    // directly. Notifications still catch up via processNewEvents's cursor.
  }

  return id;
}

/** Same as logEvent, but swallows errors — for call sites (auth) that must not
 *  fail just because the event log's database happens to be unreachable. */
export async function logEventSafe(e: LogEventInput): Promise<void> {
  try {
    await logEvent(e);
  } catch {
    // best-effort logging only
  }
}

/**
 * Read recent events, newest first. M7 polls with `sinceId` to pick up only what
 * it has not seen yet.
 */
export async function listEvents(opts?: {
  sinceId?: number;
  type?: string | null;
  /** Inclusive start of a `ts` range — a date (`2026-01-01`) or timestamp. */
  from?: string | null;
  /** Inclusive end of a `ts` range. */
  to?: string | null;
  limit?: number;
}): Promise<EventRow[]> {
  const sql = getDb();
  const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 500);
  return (await sql`
    select id, ts, type, module, actor, entity_type, entity_id, payload
    from events
    where id > ${opts?.sinceId ?? 0}
      and (${opts?.type ?? null}::text is null or type = ${opts?.type ?? null})
      and (${opts?.from ?? null}::timestamptz is null or ts >= ${opts?.from ?? null}::timestamptz)
      and (${opts?.to ?? null}::timestamptz is null or ts <= ${opts?.to ?? null}::timestamptz)
    order by id desc
    limit ${limit}
  `) as EventRow[];
}
