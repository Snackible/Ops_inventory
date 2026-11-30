import { getHamper } from "@/lib/hampers";
import { ok, fail, route } from "@/lib/api";

// GET /api/hampers/:code — the batch and its contents.
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const data = await getHamper(code);
    if (!data) return fail("Hamper not found", 404);
    return ok(data);
  });
}
