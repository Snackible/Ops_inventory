import { reviewHamper } from "@/lib/hampers";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// POST /api/hampers/:code/qc  { decision:"approve"|"reject", sampleSize?, contentsMatch?,
//   photoUrl?, rejectScope?, rejectedUnits?, note? }   — QC or admin only.
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "qc", "admin")) return fail("QC only", 403);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (b?.decision !== "approve" && b?.decision !== "reject") return fail("decision must be approve or reject");
    try {
      const hamper = await reviewHamper({
        hamperCode: code,
        decision: b.decision,
        sampleSize: b.sampleSize == null ? null : Number(b.sampleSize),
        contentsMatch: typeof b.contentsMatch === "boolean" ? b.contentsMatch : null,
        photoUrl: typeof b.photoUrl === "string" ? b.photoUrl : null,
        rejectScope: b.rejectScope === "all" || b.rejectScope === "some" ? b.rejectScope : null,
        rejectedUnits: b.rejectedUnits == null ? null : Number(b.rejectedUnits),
        note: typeof b.note === "string" ? b.note : null,
        reviewedBy: user.username,
      });
      return ok({ hamper });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "QC failed");
    }
  }));
}
