import { readTab, OPS_ROLES_TAB, USERS_TAB, isLoginsConfigured } from "./loginsSheet";
import { parseUsers } from "./usersTable";
import type { Role } from "./session";

// The Ops Inventory roles tab — a NEW tab in the shared logins spreadsheet that
// the admin creates: username | ops_inventory_role (operator / qc / admin).
// Columns are found by header name (like the Users tab), in any order.
//
// Decision (28 Nov): sign-in is BLOCKED for anyone not listed here, even if their
// shared role is ops/admin. So a missing row means getAppRole returns null.

const TTL_MS = 5 * 60 * 1000;

const norm = (h: string) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function normaliseRole(raw: string): Role | null {
  const r = norm(raw);
  if (r === "operator" || r === "op" || r === "ops" || r === "user") return "operator";
  if (r === "qc" || r === "quality" || r === "quality control") return "qc";
  if (r === "admin" || r === "administrator") return "admin";
  return null;
}

let cache: { map: Map<string, Role>; at: number } | null = null;

async function loadRoles(): Promise<Map<string, Role>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.map;
  const rows = await readTab(OPS_ROLES_TAB);
  const map = new Map<string, Role>();
  if (rows.length > 0) {
    const header = rows[0].map(norm);
    const userCol = header.findIndex((h) => ["username", "user name", "user", "login"].includes(h));
    const roleCol = header.findIndex((h) =>
      ["ops inventory role", "ops role", "role", "inventory role"].includes(h),
    );
    if (userCol >= 0 && roleCol >= 0) {
      for (let i = 1; i < rows.length; i++) {
        const username = String(rows[i][userCol] ?? "").trim().toLowerCase();
        const role = normaliseRole(String(rows[i][roleCol] ?? ""));
        if (username && role) map.set(username, role);
      }
    }
  }
  cache = { map, at: Date.now() };
  return map;
}

/** The Ops Inventory role for a username, or null if they are not in the tab
 *  (which blocks sign-in). Matched case-insensitively. */
export async function getAppRole(username: string): Promise<Role | null> {
  const map = await loadRoles();
  return map.get(username.trim().toLowerCase()) ?? null;
}

/** Email addresses of every admin, for reminder emails. [] when the sheet isn't configured. */
export async function getAdminEmails(): Promise<string[]> {
  if (!isLoginsConfigured) return [];
  const [roles, userRows] = await Promise.all([loadRoles(), readTab(USERS_TAB)]);
  const { users } = parseUsers(userRows) as unknown as { users: { username: string; email: string }[] };
  const emails = new Set<string>();
  for (const u of users) {
    const role = roles.get(u.username.trim().toLowerCase());
    if (role === "admin" && u.email) emails.add(u.email.trim());
  }
  return Array.from(emails);
}
