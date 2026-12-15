import { getCurrentUser } from "@/lib/session";
import { saveSubscription, removeSubscription } from "@/lib/push";
import { ok, fail, route } from "@/lib/api";

// POST   /api/push/subscribe — save this device's push subscription.
// DELETE /api/push/subscribe — forget it (body: { endpoint }).
export async function POST(req: Request) {
  return route(async () => {
    const user = await getCurrentUser();
    const sub = await req.json().catch(() => null);
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return fail("Not a valid push subscription");
    }
    await saveSubscription(user.username, user.role, sub, req.headers.get("user-agent"));
    return ok({ saved: true });
  });
}

export async function DELETE(req: Request) {
  return route(async () => {
    await getCurrentUser();
    const b = await req.json().catch(() => ({}));
    if (!b.endpoint) return fail("Pass endpoint");
    await removeSubscription(b.endpoint);
    return ok({ removed: true });
  });
}
