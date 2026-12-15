import { getDueRtoReminders, getExpiringRtoReminders } from "@/lib/rto";
import { getAdminEmails } from "@/lib/opsRoles";
import { sendEmail } from "@/lib/email";
import { notifyRtoDue } from "@/lib/notifications";
import { ok, fail, route } from "@/lib/api";

export const dynamic = "force-dynamic";

// GET /api/cron/rto-reminders — Vercel Cron, daily (see vercel.json). Emails
// every Ops Inventory admin when an active RTO's expected delivery has passed,
// or a reused batch line is close to expiry, and also drops a bell/push
// notification for the due-or-overdue ones (getDueRtoReminders already
// covers "due today" via expected_delivery <= current_date, not just
// strictly-overdue). Sends nothing when both lists are empty, so admins
// don't get an email every day for no reason.
export async function GET(req: Request) {
  return route(async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return fail("CRON_SECRET is not configured", 503);
    if (req.headers.get("authorization") !== `Bearer ${secret}`) return fail("Unauthorized", 401);

    const [due, expiring, recipients] = await Promise.all([
      getDueRtoReminders(),
      getExpiringRtoReminders(14),
      getAdminEmails(),
    ]);

    await notifyRtoDue(due).catch(() => {}); // best-effort; the email below is the primary channel

    if (due.length === 0 && expiring.length === 0) return ok({ sent: false, due: 0, expiring: 0 });
    if (recipients.length === 0) return ok({ sent: false, due: due.length, expiring: expiring.length, reason: "no admin emails on file" });

    const dueRows = due
      .map((d) => `<li><b>${d.case_code}</b>${d.vendor ? ` — ${d.vendor}` : ""}: expected ${d.expected_delivery}, ${d.days_overdue} day(s) overdue</li>`)
      .join("");
    const expiringRows = expiring
      .map((e) => `<li><b>${e.case_code}</b> ${e.sku} (${e.batch_no}): ${e.qty_returned} units, expires ${e.expiry_date} (${e.days_to_expiry <= 0 ? "expired" : `${e.days_to_expiry} day(s) left`})</li>`)
      .join("");
    const html = `
      ${due.length > 0 ? `<h2>RTOs overdue for delivery</h2><ul>${dueRows}</ul>` : ""}
      ${expiring.length > 0 ? `<h2>Reused stock close to expiry</h2><ul>${expiringRows}</ul>` : ""}
    `.trim();

    await sendEmail({
      to: recipients,
      subject: `RTO reminders: ${due.length} overdue, ${expiring.length} near expiry`,
      html,
    });

    return ok({ sent: true, due: due.length, expiring: expiring.length, recipients: recipients.length });
  });
}
