import { notFound } from "next/navigation";
import { ArrowUUpLeft } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import RtoCaseDetail from "@/components/RtoCaseDetail";
import { can, getCurrentUser } from "@/lib/session";
import { getCaseDetail } from "@/lib/rto";

export const dynamic = "force-dynamic";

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
  const detail = await getCaseDetail(code);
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
        <RtoCaseDetail detail={detail} />
      </div>
    </AppShell>
  );
}
