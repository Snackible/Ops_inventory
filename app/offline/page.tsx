export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main id="main" className="mx-auto max-w-md p-6 text-center">
      <h1 className="text-lg font-semibold">You&apos;re offline</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        This screen hasn&apos;t been opened yet, so there&apos;s no saved copy. Reconnect to
        load it. Screens you&apos;ve already visited still work offline.
      </p>
    </main>
  );
}
