import { Resend } from "resend";
import { optionalEnv } from "./env";

// Thin Resend wrapper. Only RTO reminders use this today (M9) — kept generic so
// a later module can reuse it. Silently does nothing when unconfigured, so a
// dev environment without RESEND_API_KEY never crashes a request/cron run.

export const isEmailConfigured = Boolean(optionalEnv("RESEND_API_KEY"));

let client: Resend | null = null;
function getClient(): Resend {
  if (!client) client = new Resend(optionalEnv("RESEND_API_KEY"));
  return client;
}

export async function sendEmail(input: {
  to: string[];
  subject: string;
  html: string;
}): Promise<void> {
  if (!isEmailConfigured || input.to.length === 0) return;
  const from = optionalEnv("RESEND_FROM") || "Ops Inventory <onboarding@resend.dev>";
  const res = await getClient().emails.send({ from, to: input.to, subject: input.subject, html: input.html });
  if (res.error) throw new Error(res.error.message);
}
