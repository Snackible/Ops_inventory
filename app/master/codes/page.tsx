import Link from "next/link";
import AppShell from "@/components/AppShell";
import CodeManager from "@/components/CodeManager";
import { getCurrentUser } from "@/lib/session";
import { listFlavourCodes, type FlavourCode } from "@/lib/flavourCodes";

export const dynamic = "force-dynamic";

async function loadCodes(): Promise<{ codes: FlavourCode[]; dbReady: boolean }> {
  try {
    return { codes: await listFlavourCodes(), dbReady: true };
  } catch {
    return { codes: [], dbReady: false };
  }
}

export default async function CodesPage() {
  const user = await getCurrentUser();
  const { codes, dbReady } = await loadCodes();

  return (
    <AppShell user={user}>
      <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
        <Link href="/master" className="hover:text-[var(--accent)]">
          Master data
        </Link>
        <span>/</span>
        <span className="text-[var(--text-primary)]">Flavour codes</span>
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Flavour codes</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Two letters per bulk item. Used as the first part of every batch code
        (e.g. <span className="font-mono">PR</span>07-00042).
      </p>

      {!dbReady ? (
        <div className="mt-5 rounded-xl border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4 text-sm text-[var(--text-secondary)]">
          Database not connected. Run <code>npm run db:migrate</code> to load the
          Appendix A codes.
        </div>
      ) : (
        <div className="mt-5">
          <CodeManager codes={codes} />
        </div>
      )}
    </AppShell>
  );
}
