// TEMPORARY stub, replaced by M1 (Login & roles).
//
// Until M1 lands, there is no real sign-in, so every request is treated as this
// dev user. That lets the app shell and the module screens be built and clicked
// through now. M1 will replace getCurrentUser() with a real session read against
// the shared logins sheet + the Ops Inventory roles tab.
//
// DO NOT go to production with this stub in place.

export type Role = "operator" | "qc" | "admin";

export interface CurrentUser {
  username: string;
  displayName: string;
  role: Role;
}

export async function getCurrentUser(): Promise<CurrentUser> {
  return { username: "dev", displayName: "Dev User (stub)", role: "admin" };
}

/** Convenience guard other modules can use once M1 provides real roles. */
export function can(user: CurrentUser, ...roles: Role[]): boolean {
  return roles.includes(user.role);
}
