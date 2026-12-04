import Link from "next/link";
import AppShell from "@/components/AppShell";
import AdminEditEntries from "@/components/AdminEditEntries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminEditPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <p className="text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Edit past entries
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Edit past entries</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Correct a lot, hamper batch, dispatch or pack run already on file. Load it by its code, fix what&apos;s
        wrong, and save — stock already consumed or returned elsewhere is protected, not overwritten.
      </p>
      <div className="mt-5">
        <AdminEditEntries />
      </div>
    </AppShell>
  );
}
