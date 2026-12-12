import { listFlavourCodes, createSuggestion, type FlavourStatus } from "@/lib/flavourCodes";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET  /api/master/flavour-codes?status=confirmed|suggested|retired
// POST /api/master/flavour-codes  { name, category }  -> app suggests a code
export async function GET(req: Request) {
  return route(async () => {
    const status = new URL(req.url).searchParams.get("status") as FlavourStatus | null;
    const codes = await listFlavourCodes(status ?? undefined);
    return ok({ codes });
  });
}

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const body = await req.json().catch(() => null);
    if (!body || typeof body.name !== "string") return fail("name is required");
    const created = await createSuggestion({
      name: body.name,
      category: typeof body.category === "string" ? body.category : "",
      suggestedBy: user.username,
    });
    return ok({ code: created }, 201);
  }));
}
