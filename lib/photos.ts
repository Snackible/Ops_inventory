import { createSign } from "node:crypto";
import { optionalEnv } from "./env";

// Photo upload to a Google Shared Drive folder, via the same service account.
// Used for vendor label photos on inward (M3) and optional QC photos (M5). Photos
// are shrunk on the phone before upload (the client does that); here we just store
// the bytes and return a link.
//
// IMPORTANT (PLAN.md 8c): a service account has no My Drive storage of its own, so
// PHOTO_DRIVE_FOLDER_ID must be a folder inside a SHARED DRIVE with the service
// account added as a member. supportsAllDrives=true is required on the call.

// Full "drive" scope, not "drive.file": drive.file only sees files this app
// created itself, so a folder that a person made and shared with the service
// account comes back 404. The account can still only reach what's shared with it.
const SCOPE = "https://www.googleapis.com/auth/drive";

export const isPhotosConfigured = Boolean(
  optionalEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL") &&
    optionalEnv("GOOGLE_PRIVATE_KEY") &&
    optionalEnv("PHOTO_DRIVE_FOLDER_ID"),
);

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

export interface UploadedPhoto {
  id: string;
  url: string;
}

/** Upload image bytes to the Shared Drive folder. Returns the file id and a
 *  viewable link. Throws when photos are not configured. */
export async function uploadPhoto(
  bytes: Buffer,
  filename: string,
  mimeType: string,
): Promise<UploadedPhoto> {
  if (!isPhotosConfigured) throw new Error("Photo storage is not configured");
  const folderId = process.env.PHOTO_DRIVE_FOLDER_ID!;
  const boundary = `ops-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({ name: filename, parents: [folderId] });

  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`),
    Buffer.from(metadata),
    Buffer.from(`\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Drive upload failed (${res.status}) ${detail.slice(0, 200)}`);
  }
  const data = (await res.json()) as { id: string };
  return { id: data.id, url: `https://drive.google.com/file/d/${data.id}/view` };
}
