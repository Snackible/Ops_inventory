import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createToken,
  verifyToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from "./sessionToken";
import { isLoginsConfigured } from "./loginsSheet";

// Sessions for Ops Inventory. Replaced the M0 build-time stub: the signed-in user
// now comes from a signed cookie set at login (M1). When the shared logins sheet
// is not configured, a dev sign-in is offered so the app stays usable locally.

export type Role = "operator" | "qc" | "admin";

export interface CurrentUser {
  username: string;
  displayName: string;
  role: Role;
}

/** True when real sign-in is wired up; false enables the dev sign-in. */
export const isAuthConfigured = isLoginsConfigured;

/** The signed-in user, or null. Does not redirect — for API routes and /login. */
export async function getSessionUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const payload = verifyToken(token);
  if (!payload) return null;
  return { username: payload.username, displayName: payload.displayName, role: payload.role };
}

/** The signed-in user; redirects to /login when there is none. For pages. */
export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** Set the session cookie. Call only from a route handler or server action. */
export async function createSession(user: CurrentUser): Promise<void> {
  const token = createToken(user);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Role guard other modules use: can(user, "admin") etc. */
export function can(user: CurrentUser, ...roles: Role[]): boolean {
  return roles.includes(user.role);
}
