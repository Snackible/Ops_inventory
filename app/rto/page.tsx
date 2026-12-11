import { Suspense } from "react";
import Link from "next/link";
import { ArrowUUpLeft } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import PillTabs from "@/components/PillTabs";
import RtoCaseForm from "@/components/RtoCaseForm";
import { FormSkeleton, ListSkeleton } from "@/components/Skeletons";
import { can, getCurrentUser } from "@/lib/session";
import { listCases, listActiveCases, getRtoAutofill, type RtoCase } from "@/lib/rto";
import { getCatalog, type CatalogItem } from "@/lib/ratecard";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

const STATUS_STYLE: Record<string, string> = {
  open: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  in_progress: "bg-[var(--c-blue-soft)] text-[var(--c-blue)]",
  closed: "bg-[var(--ok-soft-bg)] text-[var(--ok)]",
};
const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  in_progress: "In progress",
  closed: "Closed",
};

export default async function RtoPage() {
  const user = await getCurrentUser();
  if (!can(user, "operator", "qc", "admin")) {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">RTO</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Operator, QC or admin only.</p>
      </AppShell>
    );
  }
  const canAccept = can(user, "operator", "admin");

  return (
    <AppShell user={user}>
      <PageHeader
        title="RTO"
        description="Accept a truck return or a bounced-back dispatch as a case. Add its product lines, disposition and packaging from the case page."
        tone="warn"
        Icon={ArrowUUpLeft}
      />

      <div className="mt-5">
        <PillTabs
          tabs={[
            {
              key: "active",
              label: "Active",
              content: (
                <>
                  <section>
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Active RTOs — awaiting delivery
                    </h2>
                    <div className="mt-2">
                      <Suspense fallback={<ListSkeleton rows={4} />}>
                        <ActiveCases />
                      </Suspense>
                    </div>
                  </section>
                  <section className="mt-6">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Recent cases — tracking
                    </h2>
                    <div className="mt-2">
                      <Suspense fallback={<ListSkeleton rows={4} />}>
                        <RecentCases />
                      </Suspense>
                    </div>
                  </section>
                </>
              ),
            },
            ...(canAccept
              ? [
                  {
                    key: "new",
                    label: "Add new",
                    content: (
                      <Suspense fallback={<FormSkeleton />}>
                        <RtoCaseFormWithCatalog />
                      </Suspense>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </div>
    </AppShell>
  );
}

async function RtoCaseFormWithCatalog() {
  const [catalog, autofill] = await Promise.all([
    safe(() => getCatalog(), [] as CatalogItem[]),
    safe(() => getRtoAutofill(), { vendors: [] as string[], owners: [] as string[] }),
  ]);
  return <RtoCaseForm catalog={catalog} vendors={autofill.vendors} owners={autofill.owners} />;
}

function CaseRow({ c }: { c: RtoCase }) {
  return (
    <li key={c.case_code}>
      <Link
        href={`/rto/${c.case_code}`}
        className="card flex items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--app-bg-tint)]"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--warn-soft-bg)] text-[var(--warn)]">
          <ArrowUUpLeft size={14} weight="duotone" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{c.case_code}</span>
          {c.vendor && <span className="ml-2 text-[var(--text-secondary)]">{c.vendor}</span>}
          {c.reason && <span className="ml-2 text-xs text-[var(--text-muted)]">{c.reason}</span>}
        </span>
        <span className="ml-2 shrink-0 text-xs text-[var(--text-muted)]">
          {c.arrival_date ? c.arrival_date : c.expected_delivery ? `Due ${c.expected_delivery}` : ""}
        </span>
        <span className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[c.status] ?? ""}`}>
          {STATUS_LABEL[c.status] ?? c.status}
        </span>
      </Link>
    </li>
  );
}

async function ActiveCases() {
  const cases = await safe(() => listActiveCases(20), [] as RtoCase[]);
  if (cases.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">None — every registered case has been delivered.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {cases.map((c) => (
        <CaseRow key={c.case_code} c={c} />
      ))}
    </ul>
  );
}

async function RecentCases() {
  const cases = await safe(() => listCases(undefined, 20), [] as RtoCase[]);
  if (cases.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">None yet.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {cases.map((c) => (
        <CaseRow key={c.case_code} c={c} />
      ))}
    </ul>
  );
}
