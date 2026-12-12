import Link from "next/link";
import { FolderOpen, ArrowSquareOut } from "@phosphor-icons/react/dist/ssr";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { listPhotoLinks, photoFolderUrl, PHOTO_KIND_LABEL, type PhotoKind } from "@/lib/photoLinks";

export const dynamic = "force-dynamic";

// Admin: every photo / invoice uploaded to Google Drive, in one list with a
// direct link to each file and to the Drive folder itself.

const KINDS = Object.keys(PHOTO_KIND_LABEL) as PhotoKind[];

export default async function PhotosPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; q?: string }>;
}) {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Photos</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  const { kind, q } = await searchParams;
  const activeKind = KINDS.find((k) => k === kind);
  const query = (q ?? "").trim().toLowerCase();
  const all = await listPhotoLinks();
  const photos = all.filter(
    (p) =>
      (!activeKind || p.kind === activeKind) &&
      (!query || `${p.ref} ${p.detail ?? ""} ${p.by ?? ""}`.toLowerCase().includes(query)),
  );
  const folder = photoFolderUrl();

  const chip = (href: string, on: boolean, label: string) => (
    <Link
      key={label}
      href={href}
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
        on
          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
          : "bg-[var(--input-bg)] text-[var(--text-secondary)] hover:text-[var(--accent)]"
      }`}
    >
      {label}
    </Link>
  );
  const qs = (k?: string) => {
    const p = new URLSearchParams();
    if (k) p.set("kind", k);
    if (q) p.set("q", q);
    const s = p.toString();
    return `/admin/photos${s ? `?${s}` : ""}`;
  };

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Photos
      </div>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Photos &amp; files</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Every label photo, invoice and QC photo uploaded to Drive — {all.length} in total.
          </p>
        </div>
        {folder && (
          <a href={folder} target="_blank" rel="noopener noreferrer" className="btn btn-primary px-3 py-2 text-xs">
            <FolderOpen size={15} weight="duotone" />
            Open Drive folder
          </a>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {chip(qs(), !activeKind, "All")}
        {KINDS.map((k) => chip(qs(k), activeKind === k, PHOTO_KIND_LABEL[k]))}
      </div>

      <form method="get" className="mt-3 flex gap-2">
        {activeKind && <input type="hidden" name="kind" value={activeKind} />}
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="Search batch / hamper code, product or person"
          className="field flex-1"
        />
        <button className="btn btn-ghost px-3 py-2 text-xs">Search</button>
      </form>

      <ul className="mt-4 divide-y divide-[var(--panel-border)] rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)]">
        {photos.length === 0 && (
          <li className="p-4 text-sm text-[var(--text-muted)]">No uploads match.</li>
        )}
        {photos.map((p, i) => (
          <li key={`${p.kind}-${p.ref}-${i}`} className="flex items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-accent">{PHOTO_KIND_LABEL[p.kind]}</span>
                <span className="font-mono text-sm">{p.ref}</span>
              </div>
              <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                {[p.detail, p.by, new Date(p.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost shrink-0 px-2.5 py-1.5 text-xs"
            >
              Open
              <ArrowSquareOut size={14} />
            </a>
          </li>
        ))}
      </ul>
    </AppShell>
  );
}
