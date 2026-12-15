import * as webpush from "web-push";
import { getDb } from "./db";

// M7 Notifications, the OS-push half: every notification already created in
// the `notifications` table (lib/notifications.ts) also goes out as a real
// push to any device that opted in, so it shows up even with the app closed.
//
// Subscriptions carry the role they were made under rather than looking it up
// live — same tradeoff notifications.recipient_role already makes — so
// sending a push never depends on an external (Sheets) fetch.

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
// A URL subject (rather than mailto:) keeps no one's personal email in what's
// sent to the push service.
const SUBJECT = process.env.VAPID_SUBJECT || "https://ops-inventory-blue.vercel.app";

export const isPushConfigured = Boolean(PUBLIC_KEY && PRIVATE_KEY);

if (isPushConfigured) {
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY!, PRIVATE_KEY!);
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function saveSubscription(
  username: string,
  role: string | null,
  sub: PushSubscriptionInput,
  userAgent: string | null,
): Promise<void> {
  const sql = getDb();
  await sql`
    insert into push_subscriptions (username, role, endpoint, p256dh, auth, user_agent)
    values (${username}, ${role}, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${userAgent})
    on conflict (endpoint) do update set
      username = excluded.username,
      role = excluded.role,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent
  `;
}

export async function removeSubscription(endpoint: string): Promise<void> {
  const sql = getDb();
  await sql`delete from push_subscriptions where endpoint = ${endpoint}`;
}

export interface PushPayload {
  title: string;
  body?: string | null;
  url?: string;
  tag?: string;
}

/** Push to every device subscribed as this username or this role. Best-effort:
 *  a dead subscription (404/410) is dropped; any other failure is swallowed so
 *  one bad endpoint never blocks the rest. */
export async function sendPush(
  target: { username: string | null; role: string | null },
  payload: PushPayload,
): Promise<void> {
  if (!isPushConfigured) return;
  const sql = getDb();
  const rows = (await sql`
    select endpoint, p256dh, auth from push_subscriptions
    where (${target.username}::text is not null and username = ${target.username})
       or (${target.role}::text is not null and role = ${target.role})
  `) as { endpoint: string; p256dh: string; auth: string }[];
  if (rows.length === 0) return;

  const body = JSON.stringify(payload);
  await Promise.all(
    rows.map(async (r) => {
      try {
        await webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          body,
        );
      } catch (e) {
        const statusCode = (e as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await removeSubscription(r.endpoint).catch(() => {});
        }
        // Other failures (network blip, quota) are not this request's problem.
      }
    }),
  );
}
