import AppShell from "@/components/AppShell";
import QcQueue from "@/components/QcQueue";
import { getCurrentUser } from "@/lib/session";
import { listHampers, type Hamper } from "@/lib/hampers";

export const dynamic = "force-dynamic";

export default async function QcPage() {
  const user = await getCurrentUser();
  if (user.role !== "qc" && user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">QC</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">QC or admin only.</p>
      </AppShell>
    );
  }

  let hampers: Hamper[] = [];
  let dbReady = true;
  try {
    hampers = await listHampers("submitted");
  } catch {
    dbReady = false;
  }

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">QC queue</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Check a sample from each batch, confirm the contents match, then approve or
        reject back to the packer.
      </p>
      <div className="mt-5">
        {!dbReady ? (
          <p className="text-sm text-[var(--text-muted)]">Database not connected.</p>
        ) : (
          <QcQueue hampers={hampers} />
        )}
      </div>
    </AppShell>
  );
}
