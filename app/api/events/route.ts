import { logEvent, listEvents } from "@/lib/events";
import { ok, fail, route } from "@/lib/api";

// GET  /api/events?sinceId=0&type=&from=&to=&limit=100  — recent events, newest first.
// POST /api/events  { type, module, actor?, entityType?, entityId?, payload? }
//
// M7 polls GET to build notifications; the admin Activity log also fetches from
// here (client-side, with retry — see lib/clientFetch.ts). Modules can POST here,
// but prefer calling logEvent() directly from server code.
export async function GET(req: Request) {
  return route(async () => {
    const url = new URL(req.url);
    const sinceId = Number(url.searchParams.get("sinceId") ?? "0") || 0;
    const type = url.searchParams.get("type");
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const limit = Number(url.searchParams.get("limit") ?? "100") || 100;
    const events = await listEvents({ sinceId, type, from, to, limit });
    return ok({ events });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.type !== "string" || typeof body.module !== "string") {
      return fail("type and module are required");
    }
    const id = await logEvent(body);
    return ok({ id }, 201);
  });
}
