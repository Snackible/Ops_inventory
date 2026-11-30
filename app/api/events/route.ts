import { logEvent, listEvents } from "@/lib/events";
import { ok, fail, route } from "@/lib/api";

// GET  /api/events?sinceId=0&type=&limit=100  — recent events, newest first.
// POST /api/events  { type, module, actor?, entityType?, entityId?, payload? }
//
// M7 polls GET to build notifications. Modules can POST here, but prefer calling
// logEvent() directly from server code.
export async function GET(req: Request) {
  return route(async () => {
    const url = new URL(req.url);
    const sinceId = Number(url.searchParams.get("sinceId") ?? "0") || 0;
    const type = url.searchParams.get("type");
    const limit = Number(url.searchParams.get("limit") ?? "100") || 100;
    const events = await listEvents({ sinceId, type, limit });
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
