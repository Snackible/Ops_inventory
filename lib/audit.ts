// The audit log — who changed what, with before/after. This is the record admin
// relies on for complaints and history (PLAN.md section 6). Distinct from the
// event log: events drive notifications and workflow; audit entries are the
// permanent "who did this, and what did it look like before" trail.
//
// Append-only. Never update or delete a row.

import { getDb } from "./db";

export interface AuditInput {
  actor?: string | null;
  /** e.g. "batch.accepted", "role.changed", "dispatch.created". */
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

export async function audit(a: AuditInput): Promise<void> {
  const sql = getDb();
  await sql`
    insert into audit_log (actor, action, entity_type, entity_id, before, after)
    values (
      ${a.actor ?? null}, ${a.action}, ${a.entityType}, ${a.entityId ?? null},
      ${JSON.stringify(a.before ?? null)}::jsonb,
      ${JSON.stringify(a.after ?? null)}::jsonb
    )
  `;
}
