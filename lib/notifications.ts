import { getDb } from "./db";
import type { Role } from "./session";
import { sendPush } from "./push";
import { notificationUrl } from "./notificationLinks";

// M7 Notifications: turn events (M0) into notifications aimed at a person or a
// role, and serve each user the ones meant for them. Modules never call this
// directly — they emit events; the rules below decide who hears about them. That
// way the notification policy changes here without touching any other module.

export interface NotificationRow {
  id: number;
  created_at: string;
  recipient: string | null;
  recipient_role: string | null;
  type: string;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
}

export interface EventRow {
  id: number;
  type: string;
  actor: string | null;
  entity_type: string | null;
  entity_id: string | null;
  payload: Record<string, unknown> | null;
}

type Target = { role: Role } | { username: string };

interface Rule {
  title: string;
  body?: (e: EventRow) => string;
  targets: (e: EventRow) => Target[];
}

const admins: Target[] = [{ role: "admin" }];
const actorAnd = (e: EventRow, ...extra: Target[]): Target[] =>
  e.actor ? [{ username: e.actor }, ...extra] : extra;

// Notification policy (PLAN.md section 5). Event types with no rule are ignored.
const RULES: Record<string, Rule> = {
  "arrival.pending": {
    title: "Lot awaiting check",
    body: (e) => `${e.entity_id} needs an arrival check`,
    targets: () => [...admins, { role: "qc" }],
  },
  "inward.rejected": {
    title: "Lot rejected",
    body: (e) => `${e.entity_id} was rejected`,
    targets: (e) => actorAnd(e, { role: "admin" }),
  },
  "inward.held": {
    title: "Lot held",
    body: (e) => `${e.entity_id} was put on hold`,
    targets: (e) => actorAnd(e),
  },
  "packing.loss_flagged": {
    title: "High packing loss",
    body: (e) => `${e.entity_id}: ${(e.payload?.lossPct as number) ?? "?"}% loss`,
    targets: () => admins,
  },
  "packing.fifo_skipped": {
    title: "FIFO skipped",
    body: (e) => `${e.entity_id} packed out of order`,
    targets: () => admins,
  },
  "hamper.submitted": {
    title: "Hamper batch to check",
    body: (e) => `${e.entity_id} is ready for QC`,
    targets: () => [{ role: "qc" }],
  },
  "qc.approved": {
    title: "Hampers approved",
    body: (e) => `${e.entity_id} passed QC`,
    targets: (e) => actorAnd(e, { role: "admin" }),
  },
  "qc.rejected": {
    title: "Hampers rejected",
    body: (e) => `${e.entity_id} was sent back by QC`,
    targets: (e) => actorAnd(e, { role: "admin" }),
  },
  "dispatch.logged": {
    title: "Dispatch logged",
    body: (e) => `${e.entity_id} left the building`,
    targets: () => admins,
  },
  "rto.accepted": {
    title: "RTO case opened",
    body: (e) => {
      const vendor = e.payload?.vendor as string | undefined;
      return `${e.entity_id}${vendor ? ` · ${vendor}` : ""}`;
    },
    targets: () => admins,
  },
  "packing.completed": {
    title: "Packing run completed",
    body: (e) => `${e.entity_id} · ${(e.payload?.sku as string) ?? "?"} · ${(e.payload?.bags as number) ?? "?"} bags`,
    targets: () => admins,
  },
};

interface CreatedNotification {
  recipient: string | null;
  recipientRole: string | null;
  title: string;
  body: string | null;
  entityId: string | null;
}

/** The one place a rule turns into actual notification rows. Shared by the
 *  cursor-based catch-up below and the real-time path in lib/events.ts. */
async function applyRule(
  sql: ReturnType<typeof getDb>,
  e: EventRow,
): Promise<CreatedNotification[]> {
  const rule = RULES[e.type];
  if (!rule) return [];
  const body = rule.body ? rule.body(e) : null;
  const created: CreatedNotification[] = [];
  for (const t of rule.targets(e)) {
    const recipient = "username" in t ? t.username : null;
    const recipientRole = "role" in t ? t.role : null;
    await sql`
      insert into notifications (recipient, recipient_role, type, title, body, entity_type, entity_id, source_event_id)
      values (${recipient}, ${recipientRole}, ${e.type}, ${rule.title}, ${body}, ${e.entity_type}, ${e.entity_id}, ${e.id})
    `;
    created.push({ recipient, recipientRole, title: rule.title, body, entityId: e.entity_id });
  }
  return created;
}

/** Real-time path: called right after an event is logged (lib/events.ts) so a
 *  push goes out the moment it happens, instead of waiting for someone's
 *  browser to next poll the bell. Also nudges the cursor forward so the
 *  catch-up below never re-notifies the same event. Best-effort — never
 *  throws, since it must not fail the caller's original action. */
export async function notifyEventNow(e: EventRow): Promise<void> {
  try {
    const sql = getDb();
    const created = await applyRule(sql, e);
    await sql`update notification_cursor set last_event_id = greatest(last_event_id, ${e.id}) where id = 1`;
    await Promise.all(
      created.map((n) =>
        sendPush(
          { username: n.recipient, role: n.recipientRole },
          { title: n.title, body: n.body, url: notificationUrl(e.entity_type, n.entityId), tag: n.entityId ?? undefined },
        ),
      ),
    );
  } catch {
    // Best-effort — the event itself is already durably logged either way.
  }
}

/**
 * Catch up: turn every event newer than the cursor into notifications. Cheap and
 * idempotent via the cursor. Called when the bell is read and can also be run
 * from a schedule. Returns how many notifications it created.
 */
export async function processNewEvents(): Promise<number> {
  const sql = getDb();
  // Cursor lookup + event fetch folded into one round trip (Neon's HTTP driver
  // pays a per-query latency cost, and this runs on every notification poll).
  const events = (await sql`
    with cur as (
      select coalesce((select last_event_id from notification_cursor where id = 1), 0) as since
    )
    select e.id, e.type, e.actor, e.entity_type, e.entity_id, e.payload
    from events e, cur
    where e.id > cur.since
    order by e.id asc
    limit 500
  `) as EventRow[];
  if (events.length === 0) return 0;

  let created = 0;
  for (const e of events) {
    created += (await applyRule(sql, e)).length;
  }
  const maxId = events[events.length - 1].id;
  await sql`update notification_cursor set last_event_id = ${maxId} where id = 1`;
  return created;
}

interface RtoDueCase {
  case_code: string;
  vendor: string | null;
  expected_delivery: string;
  days_overdue: number;
}

/** Time-based, not event-based — there's no "it's now overdue" event to hang a
 *  rule off, so this is called straight from the daily rto-reminders cron
 *  (alongside the email it already sends) instead of going through applyRule.
 *  Not deduped against the previous day's run, matching that email's own
 *  behaviour: a case stays visible every day it's due or overdue. */
export async function notifyRtoDue(due: RtoDueCase[]): Promise<void> {
  if (due.length === 0) return;
  const sql = getDb();
  for (const d of due) {
    const title = d.days_overdue > 0 ? "RTO past deadline" : "RTO delivery due today";
    const body = `${d.case_code}${d.vendor ? ` · ${d.vendor}` : ""} — expected ${d.expected_delivery}${
      d.days_overdue > 0 ? `, ${d.days_overdue} day${d.days_overdue === 1 ? "" : "s"} overdue` : ""
    }`;
    await sql`
      insert into notifications (recipient, recipient_role, type, title, body, entity_type, entity_id)
      values (null, 'admin', 'rto.due', ${title}, ${body}, 'rto_case', ${d.case_code})
    `;
  }
  const first = due[0];
  await sendPush(
    { username: null, role: "admin" },
    {
      title: due.length === 1 ? (first.days_overdue > 0 ? "RTO past deadline" : "RTO delivery due today") : `${due.length} RTO deliveries due or overdue`,
      body: due.length === 1 ? `${first.case_code}${first.vendor ? ` · ${first.vendor}` : ""}` : undefined,
      url: due.length === 1 ? notificationUrl("rto_case", first.case_code) : "/rto",
    },
  );
}

/** The notifications for a user: those aimed at them by name or by their role. */
export async function listForUser(
  user: { username: string; role: Role },
  limit = 50,
): Promise<{ items: NotificationRow[]; unread: number }> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 200);
  const items = (await sql`
    select id, created_at, recipient, recipient_role, type, title, body,
           entity_type, entity_id, read_at
    from notifications
    where recipient = ${user.username} or recipient_role = ${user.role}
    order by created_at desc
    limit ${lim}
  `) as NotificationRow[];
  const unread = items.filter((n) => !n.read_at).length;
  return { items, unread };
}

export async function markRead(
  user: { username: string; role: Role },
  opts: { ids?: number[]; all?: boolean },
): Promise<void> {
  const sql = getDb();
  if (opts.all) {
    await sql`
      update notifications set read_at = now()
      where read_at is null and (recipient = ${user.username} or recipient_role = ${user.role})
    `;
    return;
  }
  if (opts.ids && opts.ids.length > 0) {
    await sql`
      update notifications set read_at = now()
      where read_at is null
        and id = any(${opts.ids})
        and (recipient = ${user.username} or recipient_role = ${user.role})
    `;
  }
}
