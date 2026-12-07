// Shown by each route's loading.tsx while its server component fetches data. The
// header and floating nav live inside each page (AppShell), so a plain spinner made
// a tab switch blank the whole chrome. This mirrors the shell — static header, a
// shaped body, and the nav pill — so switching tabs lands on a full page at once.

function Bar({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

function CardBlock({ lines = 2 }: { lines?: number }) {
  return (
    <div className="card p-4">
      <Bar className="h-3 w-24" />
      <div className="mt-3 space-y-2">
        {Array.from({ length: lines }).map((_, i) => (
          <Bar key={i} className={`h-3 ${i === lines - 1 ? "w-2/3" : "w-full"}`} />
        ))}
      </div>
    </div>
  );
}

export type SkeletonVariant = "default" | "form" | "list" | "dashboard" | "table";

function Body({ variant }: { variant: SkeletonVariant }) {
  if (variant === "dashboard") {
    return (
      <>
        <Bar className="h-7 w-40" />
        <Bar className="mt-2 h-3 w-64 max-w-full" />
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card p-3.5">
              <div className="flex items-center justify-between">
                <Bar className="h-2.5 w-16" />
                <Bar className="h-7 w-7 rounded-[9px]" />
              </div>
              <Bar className="mt-3 h-6 w-20" />
            </div>
          ))}
        </div>
        <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
          <CardBlock lines={4} />
          <CardBlock lines={4} />
        </div>
      </>
    );
  }
  if (variant === "form") {
    return (
      <>
        <Bar className="h-7 w-36" />
        <Bar className="mt-2 h-3 w-72 max-w-full" />
        <div className="mt-6 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <Bar className="h-2.5 w-20" />
              <Bar className="h-10 w-full rounded-[10px]" />
            </div>
          ))}
          <Bar className="h-10 w-32 rounded-[10px]" />
        </div>
      </>
    );
  }
  if (variant === "table") {
    return (
      <>
        <Bar className="h-3 w-28" />
        <Bar className="mt-2 h-7 w-44" />
        <Bar className="mt-2 h-3 w-64 max-w-full" />
        {/* filter row */}
        <div className="mt-5 flex flex-wrap gap-2">
          <Bar className="h-9 w-28 rounded-[10px]" />
          <Bar className="h-9 w-28 rounded-[10px]" />
          <Bar className="h-9 w-20 rounded-[10px]" />
        </div>
        <div className="mt-4 overflow-hidden rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)]">
          <div className="flex gap-3 border-b border-[var(--panel-border)] px-3 py-2.5">
            {["w-20", "w-28", "w-16", "w-24", "w-16"].map((w, i) => (
              <Bar key={i} className={`h-2.5 ${w}`} />
            ))}
          </div>
          {Array.from({ length: 8 }).map((_, r) => (
            <div key={r} className="flex items-center gap-3 border-t border-[var(--panel-border)] px-3 py-3">
              {["w-20", "flex-1", "w-16", "w-24", "w-10"].map((w, i) => (
                <Bar key={i} className={`h-3 ${w}`} />
              ))}
            </div>
          ))}
        </div>
      </>
    );
  }
  if (variant === "list") {
    return (
      <>
        <Bar className="h-7 w-36" />
        <Bar className="mt-2 h-3 w-64 max-w-full" />
        <div className="mt-5 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card flex items-center justify-between p-4">
              <div className="space-y-2">
                <Bar className="h-3 w-40" />
                <Bar className="h-2.5 w-24" />
              </div>
              <Bar className="h-6 w-14" />
            </div>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <Bar className="h-7 w-40" />
      <Bar className="mt-2 h-3 w-64 max-w-full" />
      <div className="mt-6 space-y-2.5">
        <CardBlock lines={3} />
        <CardBlock lines={2} />
      </div>
    </>
  );
}

export default function PageSkeleton({ variant = "default" }: { variant?: SkeletonVariant }) {
  return (
    <div className="flex min-h-dvh flex-col">
      {/* Header placeholder — matches AppShell's height and brand so it doesn't jump. */}
      <header className="sticky top-0 z-20 border-b border-[var(--panel-border)] bg-[color-mix(in_srgb,var(--app-bg)_82%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[760px] items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-[9px] bg-[var(--accent)] opacity-60" />
            <Bar className="h-4 w-28" />
          </div>
          <div className="flex items-center gap-2.5">
            <Bar className="h-7 w-7 rounded-full" />
            <Bar className="h-5 w-16 rounded-full" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[760px] flex-1 px-4 pt-6 pb-28">
        <Body variant={variant} />
      </main>

      {/* Floating nav placeholder. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--panel-border)] bg-[var(--panel-raised)] p-2.5 shadow-[var(--shadow-lg)]">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-1 px-2.5 py-1">
              <Bar className="h-5 w-5 rounded-md" />
              <Bar className="h-2 w-8" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
