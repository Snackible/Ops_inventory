import { redirect } from "next/navigation";
import LoginForm from "@/components/LoginForm";
import { getSessionUser, isAuthConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Already signed in → straight to the app.
  if (await getSessionUser()) redirect("/");
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <LoginForm configured={isAuthConfigured} />
    </div>
  );
}
