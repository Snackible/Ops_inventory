// Shown by a form after its change was saved to the offline queue instead of
// being sent. Tells the person it is safe, and what will happen next.
export default function QueuedNote({ show, children }: { show: boolean; children?: React.ReactNode }) {
  if (!show) return null;
  return (
    <div
      role="status"
      className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft-bg)] px-3 py-2 text-sm text-[var(--accent-soft-fg)]"
    >
      {children ?? "Saved on this device — it will sync automatically when you're back online."}
    </div>
  );
}
