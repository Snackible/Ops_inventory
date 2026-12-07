import { createSign } from "node:crypto";
import { optionalEnv } from "./env";

// Read-only Google Sheets access via a service account (JWT bearer flow), adapted
// from the PO Card Generator. M2 only reads the vendor sheet, so this is read-only.
// Credentials come from env; when they are absent, isSheetsConfigured is false and
// callers show a "not connected" state instead of throwing.

const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

// Hard cap on each Google call so a slow network can't stall a request. Vendor reads
// now come from the local mirror (lib/vendors.ts), so the only callers of this are
// background / on-demand syncs — a timeout there just means "try again next time".
const FETCH_TIMEOUT_MS = 8000;

export const isSheetsConfigured = Boolean(
  optionalEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL") &&
    optionalEnv("GOOGLE_PRIVATE_KEY") &&
    optionalEnv("VENDOR_SHEET_ID"),
);

let cachedToken: { token: string; expires: number } | null = null;

function b64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.token;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  // Vercel stores the key with literal "\n"; .env files may keep real newlines.
  const key = process.env.GOOGLE_PRIVATE_KEY!.replace(/\n/g, "\n");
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
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Google auth failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

const quoteTab = (title: string) => `'${title.replace(/'/g, "''")}'`;

/** Cell values of a tab, row by row (formatted as shown in the sheet). */
export async function readTab(title: string): Promise<string[][]> {
  const id = process.env.VENDOR_SHEET_ID!;
  const range = encodeURIComponent(quoteTab(title));
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${range}?valueRenderOption=FORMATTED_VALUE`,
    {
      headers: { Authorization: `Bearer ${await accessToken()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Google Sheets request failed (${res.status}) ${detail.slice(0, 200)}`);
  }
  const data = (await res.json()) as { values?: string[][] };
  return data.values ?? [];
}
