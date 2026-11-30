import { createHmac, timingSafeEqual } from "node:crypto";
import { optionalEnv } from "./env";

// Signed session cookie. The payload (username, role, display name) is stored in
// the cookie and HMAC-signed so it cannot be tampered with. Not encrypted — the
// contents are not secret, only their integrity matters.

export interface SessionPayload {
  username: string;
  displayName: string;
  role: "operator" | "qc" | "admin";
  // issued-at, so we can expire old cookies even before the browser does.
  iat: number;
}

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function secret(): string {
  // Prefer a dedicated secret; fall back to PIN_PEPPER so a single secret still
  // works, and finally to a dev default (fine locally, replace in production).
  return optionalEnv("SESSION_SECRET") || optionalEnv("PIN_PEPPER") || "dev-insecure-session-secret";
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function sign(data: string): string {
  return b64url(createHmac("sha256", secret()).update(data).digest());
}

export function createToken(payload: Omit<SessionPayload, "iat">): string {
  const body = b64url(JSON.stringify({ ...payload, iat: Date.now() }));
  return `${body}.${sign(body)}`;
}

export function verifyToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(body);
  // Equal-length, constant-time compare.
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (typeof payload.iat !== "number" || Date.now() - payload.iat > MAX_AGE_MS) return null;
    if (!["operator", "qc", "admin"].includes(payload.role)) return null;
    return payload;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE = "ops_session";
export const SESSION_MAX_AGE_SECONDS = MAX_AGE_MS / 1000;
