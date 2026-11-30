"use client";

import { useState } from "react";

// Sign-in screen. When the shared logins sheet is not configured, it shows a dev
// sign-in (pick a role) so the app is usable locally. When it is configured, it
// shows real sign-in plus admin-gated Register and Reset panels.

type Panel = "signin" | "register" | "reset";
type Role = "operator" | "qc" | "admin";

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Failed (${res.status})`);
  return json.data;
}

const field = "field";
const label = "field-label";

export default function LoginForm({ configured }: { configured: boolean }) {
  const [panel, setPanel] = useState<Panel>("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // shared fields
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("operator");
  const [masterPassword, setMasterPassword] = useState("");
  const [resetAdminPassword, setResetAdminPassword] = useState("");

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const signIn = () =>
    run(async () => {
      await post("/api/auth/login", configured ? { username, password } : { username, role });
      window.location.href = "/";
    });

  const register = () =>
    run(async () => {
      await post("/api/auth/register", { username, password, role, masterPassword });
      setNotice(`Added ${username} as ${role}. They can sign in now.`);
      setPanel("signin");
      setPassword("");
      setMasterPassword("");
    });

  const reset = () =>
    run(async () => {
      await post("/api/auth/reset", { username, newPassword: password, resetAdminPassword });
      setNotice(`Password reset for ${username}.`);
      setPanel("signin");
      setPassword("");
      setResetAdminPassword("");
    });

  return (
    <div className="w-full max-w-sm">
      <div className="mb-7 flex flex-col items-center text-center">
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-[13px] bg-[var(--accent)] shadow-[var(--shadow-md)]">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="var(--accent-fg)" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
            <path d="M4 8 12 4l8 4v8l-8 4-8-4z" />
            <path d="M4 8l8 4 8-4M12 12v8" />
          </svg>
        </span>
        <h1 className="text-xl font-semibold tracking-tight">Ops Inventory</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {configured ? "Sign in to continue" : "Dev sign-in · logins sheet not configured"}
        </p>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-3 rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          {notice}
        </div>
      )}

      {panel === "signin" && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            signIn();
          }}
        >
          <label className="block space-y-1">
            <span className={label}>Username</span>
            <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} required={configured} />
          </label>
          {configured ? (
            <label className="block space-y-1">
              <span className={label}>Password</span>
              <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
          ) : (
            <label className="block space-y-1">
              <span className={label}>Role (dev)</span>
              <select className={field} value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="operator">Operator</option>
                <option value="qc">QC</option>
                <option value="admin">Admin</option>
              </select>
            </label>
          )}
          <button
            type="submit"
            disabled={busy}
            className="btn btn-primary w-full"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}

      {panel === "register" && configured && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            register();
          }}
        >
          <label className="block space-y-1">
            <span className={label}>New username</span>
            <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className={label}>Password (6+ chars)</span>
            <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className={label}>Role</span>
            <select className={field} value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="operator">Operator</option>
              <option value="qc">QC</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className={label}>Master password</span>
            <input className={field} type="password" value={masterPassword} onChange={(e) => setMasterPassword(e.target.value)} required />
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary w-full">
            {busy ? "Adding…" : "Add user"}
          </button>
        </form>
      )}

      {panel === "reset" && configured && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            reset();
          }}
        >
          <label className="block space-y-1">
            <span className={label}>Username to reset</span>
            <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className={label}>New password (6+ chars)</span>
            <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="block space-y-1">
            <span className={label}>Your reset-admin password</span>
            <input className={field} type="password" value={resetAdminPassword} onChange={(e) => setResetAdminPassword(e.target.value)} required />
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary w-full">
            {busy ? "Resetting…" : "Reset password"}
          </button>
        </form>
      )}

      {configured && (
        <div className="mt-4 flex justify-center gap-4 text-xs text-[var(--text-muted)]">
          {panel !== "signin" && (
            <button onClick={() => setPanel("signin")} className="hover:text-[var(--accent)]">
              Sign in
            </button>
          )}
          {panel !== "register" && (
            <button onClick={() => setPanel("register")} className="hover:text-[var(--accent)]">
              Add a user
            </button>
          )}
          {panel !== "reset" && (
            <button onClick={() => setPanel("reset")} className="hover:text-[var(--accent)]">
              Reset a password
            </button>
          )}
        </div>
      )}
    </div>
  );
}
