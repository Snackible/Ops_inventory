import { verifyPin, hashPin } from "./pinVault";
import {
  parseUsers,
  buildUserRow,
  passwordProblem,
  isMasterAdminRole,
  isResetAdmin,
  planReset,
} from "./usersTable";
import { readTab, appendRow, writeCell, isLoginsConfigured, USERS_TAB, OPS_ROLES_TAB } from "./loginsSheet";
import { getAppRole } from "./opsRoles";
import type { Role } from "./session";

// The auth flow for Ops Inventory. Sign-in uses the shared logins sheet (same
// pinVault + PIN_PEPPER as the other dashboards), then checks the Ops Inventory
// roles tab for this app's role. A person must be in BOTH to sign in.

export { isLoginsConfigured };

export interface SessionUser {
  username: string;
  displayName: string;
  role: Role;
}

interface UserRow {
  __row: number;
  username: string;
  password: string;
  role: string;
  display_name: string;
}

/** Normalised shared role: master-admin counts as admin; ops/admin kept; else b2b. */
function sharedRole(raw: string): "ops" | "admin" | "b2b" {
  if (isMasterAdminRole(raw)) return "admin";
  const r = String(raw).trim().toLowerCase();
  return r === "ops" || r === "admin" ? r : "b2b";
}

/**
 * Verify a sign-in. Throws a user-facing Error when it fails: wrong password,
 * not an ops account, or not yet added to the Ops Inventory roles tab.
 */
export async function verifyLogin(username: string, password: string): Promise<SessionUser> {
  if (!username || !password) throw new Error("Username and password are required");
  if (!isLoginsConfigured) throw new Error("Login is not configured on this server");

  const { users } = parseUsers(await readTab(USERS_TAB)) as unknown as { users: UserRow[] };
  const wanted = username.trim().toLowerCase();

  let match: UserRow | null = null;
  for (const u of users) {
    if (u.username.trim().toLowerCase() === wanted && u.password !== "") {
      if (await verifyPin(password, u.password)) {
        match = u;
        break;
      }
    }
  }
  if (!match) throw new Error("Invalid username or password");

  if (sharedRole(match.role) === "b2b") {
    throw new Error("This account is not set up for operations. Ask an admin.");
  }

  const appRole = await getAppRole(match.username);
  if (!appRole) {
    throw new Error("You are not added to Ops Inventory yet. Ask an admin to add you to the roles tab.");
  }

  return { username: match.username, displayName: match.display_name || match.username, role: appRole };
}

/** Does `typed` match the master password (an admin/master-admin row's code)? */
async function masterMatches(typed: string, users: UserRow[]): Promise<boolean> {
  const masters = users.filter(
    (u) => (u.username.trim().toLowerCase() === "admin" || isMasterAdminRole(u.role)) && u.password !== "",
  );
  for (const m of masters) if (await verifyPin(typed, m.password)) return true;
  return false;
}

/**
 * Register a new Ops Inventory user. Gated by the master password. Adds a Users
 * row (shared role "ops") and a row in the Ops roles tab with the app role, so
 * they can sign in immediately.
 */
export async function registerUser(input: {
  username: string;
  password: string;
  role: Role;
  masterPassword: string;
}): Promise<{ username: string; role: Role }> {
  if (!isLoginsConfigured) throw new Error("Login is not configured on this server");
  const name = input.username.trim();
  if (!name) throw new Error("Username is required");
  const weak = passwordProblem(input.password);
  if (weak) throw new Error(weak);
  if (!["operator", "qc", "admin"].includes(input.role)) throw new Error("Pick a role");

  const { users, cols } = parseUsers(await readTab(USERS_TAB)) as unknown as {
    users: UserRow[];
    cols: Record<string, number>;
  };
  if (!(await masterMatches(input.masterPassword, users))) {
    throw new Error("Incorrect master password");
  }
  if (users.some((u) => u.username.trim().toLowerCase() === name.toLowerCase())) {
    throw new Error("That username already exists");
  }

  // Shared Users row (role "ops" so other ops dashboards accept them too).
  await appendRow(
    USERS_TAB,
    buildUserRow(cols, {
      username: name,
      password: await hashPin(input.password),
      role: "ops",
      account_id: "",
      display_name: name,
    }),
  );
  // Ops Inventory role, placed by the roles tab's own column order.
  await appendOpsRole(name, input.role);

  return { username: name, role: input.role };
}

/** Append [username, role] to the Ops roles tab, respecting its header order. */
async function appendOpsRole(username: string, role: Role): Promise<void> {
  const rows = await readTab(OPS_ROLES_TAB);
  const norm = (h: string) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let userCol = 0;
  let roleCol = 1;
  if (rows.length > 0) {
    const header = rows[0].map(norm);
    const u = header.findIndex((h) => ["username", "user name", "user", "login"].includes(h));
    const r = header.findIndex((h) =>
      ["ops inventory role", "ops role", "role", "inventory role"].includes(h),
    );
    if (u >= 0) userCol = u;
    if (r >= 0) roleCol = r;
  }
  const width = Math.max(userCol, roleCol) + 1;
  const row = Array(width).fill("");
  row[userCol] = username;
  row[roleCol] = role;
  await appendRow(OPS_ROLES_TAB, row);
}

/**
 * Reset a user's password. Gated by a reset-admin's own password (an admin with
 * a mark in the Reset column, the shared-sheet convention).
 */
export async function resetPassword(input: {
  username: string;
  newPassword: string;
  resetAdminPassword: string;
}): Promise<{ username: string }> {
  if (!isLoginsConfigured) throw new Error("Login is not configured on this server");
  const weak = passwordProblem(input.newPassword);
  if (weak) throw new Error(weak);

  const { users, cols } = parseUsers(await readTab(USERS_TAB)) as unknown as {
    users: UserRow[];
    cols: Record<string, number>;
  };
  const resetAdmins = users.filter(isResetAdmin);
  let authorised = false;
  for (const a of resetAdmins) {
    if (await verifyPin(input.resetAdminPassword, a.password)) {
      authorised = true;
      break;
    }
  }
  if (!authorised) throw new Error("That is not a reset admin's password");

  const [cell] = planReset({
    users,
    cols,
    username: input.username,
    passwordHash: await hashPin(input.newPassword),
  });
  // planReset gives a 0-based column; writeCell takes 0-based too.
  await writeCell(USERS_TAB, cell.row, cell.col, cell.value);
  return { username: input.username.trim() };
}
