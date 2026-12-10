import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// Landing. Admins live on Inventory now (/inventory); operators and QC reach
// their work from the bar below, so home is just a quiet welcome for them.

export default async function Home() {
  const user = await getCurrentUser();
  if (user.role === "admin") redirect("/inventory");
  const first = user.displayName.split(" ")[0];

  return (
    <AppShell user={user}>
      <header className="reveal">
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">
          Welcome back, {first}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Use the bar below to get to your work.
        </p>
      </header>
    </AppShell>
  );
}
