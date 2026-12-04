import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { getSessionUser, isAuthConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Already signed in → straight to the app.
  if (await getSessionUser()) redirect("/");
  return (
    <div className="flex min-h-dvh">
      <div className="relative hidden w-[42%] max-w-md flex-col justify-between overflow-hidden bg-[var(--accent)] px-10 py-12 text-[var(--accent-fg)] md:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage: "radial-gradient(currentColor 1.5px, transparent 1.5px)",
            backgroundSize: "24px 24px",
          }}
        />
        <div className="relative flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[color-mix(in_srgb,var(--accent-fg)_16%,transparent)]">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
              <path d="M4 8 12 4l8 4v8l-8 4-8-4z" />
              <path d="M4 8l8 4 8-4M12 12v8" />
            </svg>
          </span>
          <span className="text-[15px] font-semibold tracking-tight">Ops Inventory</span>
        </div>

        <h1 className="relative text-[2rem] font-semibold leading-[1.15] tracking-tight text-balance">
          The floor, from bulk lot to dispatch, in one place.
        </h1>

        <p className="relative text-xs text-[color-mix(in_srgb,var(--accent-fg)_60%,transparent)]">
          Snackible Operations
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <LoginForm configured={isAuthConfigured} />
      </div>
    </div>
  );
}
