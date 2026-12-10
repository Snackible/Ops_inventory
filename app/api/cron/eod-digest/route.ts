import { buildEodDigest } from "@/lib/eodDigest";
import { sendEmail } from "@/lib/email";
import { ok, fail, route } from "@/lib/api";

export const dynamic = "force-dynamic";

// GET /api/cron/eod-digest — Vercel Cron, daily at end of day (see vercel.json).
// Emails a summary of today's inward/packing/dispatch/wastage/manual-entry
// activity — never logins or other account activity. Sends nothing on a day
// with no activity, so it's never a noisy email.
export async function GET(req: Request) {
  return route(async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return fail("CRON_SECRET is not configured", 503);
    if (req.headers.get("authorization") !== `Bearer ${secret}`) return fail("Unauthorized", 401);

    const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
    const digest = await buildEodDigest(date);
    if (!digest) return ok({ sent: false, reason: "nothing to report" });

    await sendEmail({ to: ["aditi@snackible.com"], subject: digest.subject, html: digest.html });
    return ok({ sent: true, date });
  });
}
