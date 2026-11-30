import { processNewEvents, listForUser, markRead } from "@/lib/notifications";
import { getCurrentUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

// GET  /api/notifications       — catch up from the event log, then my feed.
// POST /api/notifications       — { all: true } or { ids: number[] } to mark read.
export async function GET() {
  return route(async () => {
    const user = await getCurrentUser();
    await processNewEvents().catch(() => 0); // best-effort catch-up; never blocks the read
    const { items, unread } = await listForUser(user);
    return ok({ items, unread });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const user = await getCurrentUser();
    const b = await req.json().catch(() => ({}));
    if (!b.all && !Array.isArray(b.ids)) return fail("Pass all:true or ids:[]");
    await markRead(user, { all: Boolean(b.all), ids: Array.isArray(b.ids) ? b.ids.map(Number) : undefined });
    return ok({ ok: true });
  });
}
