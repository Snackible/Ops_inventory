import { notFound } from "next/navigation";
import { ArrowUUpLeft } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import RtoCaseDetail from "@/components/RtoCaseDetail";
import { can, getCurrentUser } from "@/lib/session";
import { getCaseDetail } from "@/lib/rto";
import { getCatalog, type CatalogItem } from "@/lib/ratecard";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function RtoCasePage({ params }: { params: Promise<{ code: string }> }) {
  const user = await getCurrentUser();
  if (!can(user, "operator", "qc", "admin")) {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">RTO case</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Operator, QC or admin only.</p>
      </AppShell>
    );
  }

  const { code } = await params;
  const [detail, catalog] = await Promise.all([getCaseDetail(code), safe(() => getCatalog(), [] as CatalogItem[])]);
  if (!detail) notFound();

  return (
    <AppShell user={user}>
      <PageHeader
        title={detail.case.case_code}
        description={detail.case.vendor ? `${detail.case.vendor}${detail.case.reason ? ` · ${detail.case.reason}` : ""}` : detail.case.reason ?? undefined}
        tone="warn"
        Icon={ArrowUUpLeft}
      />
      <div className="mt-5">
        <RtoCaseDetail detail={detail} catalog={catalog} isAdmin={can(user, "admin")} />
      </div>
    </AppShell>
  );
}
