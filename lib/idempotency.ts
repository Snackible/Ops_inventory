import { NextResponse } from "next/server";
import { getDb } from "./db";

// Wrap a mutating route's work.
//  - No Idempotency-Key header (the normal online path): runs the handler as-is.
//  - A key we have already finished: returns the stored result, no re-run.
//  - A new key: claims it first (so two simultaneous replays can't both run),
//    runs the handler, and on a 2xx stores the result. On any failure the claim
//    is released so a corrected retry can still go through.
// A claim older than CLAIM_TTL_S is treated as abandoned (the server died mid-run).

const CLAIM_TTL_S = 120;
const KEEP_DAYS = 30;

function inProgress(): NextResponse {
  // 503 is "try again" to the offline queue — it keeps the item and retries later.
  return NextResponse.json(
    { ok: false, error: "This change is already being processed — try again shortly" },
    { status: 503, headers: { "Retry-After": "5" } },
  );
}

export async function withIdempotency(
  req: Request,
  handler: () => Promise<NextResponse> | NextResponse,
): Promise<NextResponse> {
  const key = req.headers.get("Idempotency-Key");
  if (!key || key.length > 100) return await handler();

  const sql = getDb();
  const path = new URL(req.url).pathname;

  const claimed = (await sql`
    insert into idempotency_keys (key, method, path, status, response)
    values (${key}, ${req.method}, ${path}, 0, '{}'::jsonb)
    on conflict (key) do nothing
    returning key
  `) as { key: string }[];

  if (claimed.length === 0) {
    const seen = (await sql`
      select status, response from idempotency_keys where key = ${key}
    `) as { status: number; response: unknown }[];
    const row = seen[0];
    if (row && row.status !== 0) return NextResponse.json(row.response, { status: row.status });

    // Still running (or abandoned). Re-claim only if the earlier claim is stale.
    const reclaimed = (await sql`
      update idempotency_keys set created_at = now()
      where key = ${key} and status = 0
        and created_at < now() - make_interval(secs => ${CLAIM_TTL_S})
      returning key
    `) as { key: string }[];
    if (reclaimed.length === 0) return inProgress();
  }

  let res: NextResponse;
  try {
    res = await handler();
  } catch (e) {
    await sql`delete from idempotency_keys where key = ${key} and status = 0`;
    throw e;
  }

  // Only remember replayable successes. 4xx/5xx release the claim.
  const body = res.status >= 200 && res.status < 300 ? await res.clone().json().catch(() => null) : null;
  if (body !== null) {
    await sql`
      update idempotency_keys
      set status = ${res.status}, response = ${JSON.stringify(body)}::jsonb, created_at = now()
      where key = ${key}
    `;
  } else {
    await sql`delete from idempotency_keys where key = ${key} and status = 0`;
  }

  // Housekeeping: occasionally drop old keys.
  if (Math.random() < 0.02) {
    await sql`delete from idempotency_keys where created_at < now() - make_interval(days => ${KEEP_DAYS})`.catch(
      () => {},
    );
  }
  return res;
}
