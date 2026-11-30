import { getDb } from "@/lib/db";
import { ok, fail, route } from "@/lib/api";

// GET /api/health — checks the app is up and the database answers.
export async function GET() {
  return route(async () => {
    try {
      const sql = getDb();
      const rows = (await sql`select now() as now`) as { now: string }[];
      return ok({ status: "ok", db: "connected", now: rows[0].now });
    } catch (e) {
      const message = e instanceof Error ? e.message : "db error";
      return fail(`database not reachable: ${message}`, 503);
    }
  });
}
