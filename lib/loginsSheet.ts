import { createSign } from "node:crypto";
import { optionalEnv } from "./env";

// Access to the shared Snackible logins spreadsheet (the same one OpsxB2B
// Dashboard, B2B Delivery Tracker and CRM sign in against). Full read+write scope
// because register/reset write back to it. Credentials come from env; when they
// are absent, isLoginsConfigured is false and the app falls back to dev login.
//
// This is a SEPARATE spreadsheet from the vendor sheet (lib/googleSheets.ts),
// and holds credentials, so it keeps its own helper.

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export const isLoginsConfigured = Boolean(
  optionalEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL") &&
    optionalEnv("GOOGLE_PRIVATE_KEY") &&
    optionalEnv("LOGINS_SHEET_ID"),
);

export const USERS_TAB = optionalEnv("LOGINS_USERS_TAB") || "Users";
export const OPS_ROLES_TAB = optionalEnv("OPS_ROLES_TAB") || "Ops Inventory Roles";

let cachedToken: { token: string; expires: number } | null = null;

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.token;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  const key = process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: email,
      scope: SCOPE,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${b64url(signer.sign(key))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`Google auth failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

const sheetId = () => process.env.LOGINS_SHEET_ID!;
const quoteTab = (title: string) => `'${title.replace(/'/g, "''")}'`;
const colLetter = (i: number): string => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

async function api<T>(path: string, init?: { method: string; body: unknown }): Promise<T> {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId()}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      ...(init ? { "Content-Type": "application/json" } : {}),
    },
    body: init ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Logins sheet request failed (${res.status}) ${detail.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/** Rows of a tab (row 1 = headers). Returns [] if the tab is missing. */
export async function readTab(title: string): Promise<string[][]> {
  try {
    const range = encodeURIComponent(quoteTab(title));
    const data = await api<{ values?: string[][] }>(`/values/${range}?valueRenderOption=FORMATTED_VALUE`);
    return data.values ?? [];
  } catch (e) {
    // A missing tab (e.g. the Ops roles tab not created yet) is not an error here.
    if (e instanceof Error && /\(400\)|\(404\)|Unable to parse range/.test(e.message)) return [];
    throw e;
  }
}

/** Append a row (as entered by hand) to the bottom of a tab. */
export async function appendRow(title: string, row: (string | number)[]): Promise<void> {
  const range = encodeURIComponent(quoteTab(title));
  await api(`/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    body: { values: [row] },
  });
}

/** Overwrite one cell (1-based row, 0-based column). */
export async function writeCell(
  title: string,
  row: number,
  col: number,
  value: string | number,
): Promise<void> {
  const a1 = encodeURIComponent(`${quoteTab(title)}!${colLetter(col)}${row}`);
  await api(`/values/${a1}?valueInputOption=USER_ENTERED`, {
    method: "PUT",
    body: { values: [[value]] },
  });
}
