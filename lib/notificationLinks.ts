// Where tapping a notification should go. Pure and dependency-free so both
// the server (push payload) and the client (NotificationBell) import it
// directly instead of agreeing on the mapping twice. Entity types with no
// detail page of their own (or no id) fall back to the app's home page.
export function notificationUrl(entityType: string | null, entityId: string | null): string {
  if (!entityId) return "/";
  switch (entityType) {
    case "rto_case":
      return `/rto/${entityId}`;
    case "run": // packing runs have no detail page yet — the pack page lists them
      return "/pack";
    default:
      return "/";
  }
}
