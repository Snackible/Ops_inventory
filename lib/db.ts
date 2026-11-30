// Neon (Postgres) client, shared by every module.
//
// Use it as a tagged template — parameters become bind params, so it is safe
// against SQL injection:
//
//   import { getDb } from "@/lib/db";
//   const sql = getDb();
//   const rows = await sql`select * from events where id = ${id}`;
//
// The client is created lazily on first use so that `next build` (which imports
// modules without a DATABASE_URL) does not fail at import time.

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { getEnv } from "./env";

let client: NeonQueryFunction<false, false> | null = null;

export function getDb(): NeonQueryFunction<false, false> {
  if (!client) {
    client = neon(getEnv("DATABASE_URL"));
  }
  return client;
}
