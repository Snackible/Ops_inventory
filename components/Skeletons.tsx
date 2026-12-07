// Section-shaped fallbacks for the <Suspense> boundaries inside each page. The page
// shell (header, nav, title) renders instantly; these stand in for just the data
// region while it streams, so a tab switch never blanks the chrome. They mirror the
// shapes in PageSkeleton (which still covers the whole-page loading.tsx boundary).

function Bar({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

/** A form: a handful of labelled inputs and a submit button. */
export function FormSkeleton({ fields = 5 }: { fields?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-1.5">
          <Bar className="h-2.5 w-20" />
          <Bar className="h-10 w-full rounded-[10px]" />
        </div>
      ))}
      <Bar className="h-10 w-32 rounded-[10px]" />
    </div>
  );
}

/** A stack of card rows — recent lists, master sources, queues. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card flex items-center justify-between p-4">
          <div className="space-y-2">
            <Bar className="h-3 w-40" />
            <Bar className="h-2.5 w-24" />
          </div>
          <Bar className="h-6 w-14" />
        </div>
      ))}
    </div>
  );
}

/** A single wide bar — a banner or a one-line status strip. */
export function BannerSkeleton() {
  return <Bar className="h-12 w-full rounded-xl" />;
}
