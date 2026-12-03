// Shown by each route's loading.tsx while its server component fetches data
// (Neon + the live vendor sheet + PO Card Generator can all take a moment) -
// without it, a click just sits frozen with nothing on screen until it resolves.
export default function PageSpinner() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--panel-border)] border-t-[var(--accent)]" />
    </div>
  );
}
