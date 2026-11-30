// API conventions for route handlers. Every endpoint returns JSON shaped as
//   { ok: true, data }   or   { ok: false, error }
// and wraps its body in `route()` so an unexpected throw becomes a clean 500
// instead of leaking a stack trace.

import { NextResponse } from "next/server";

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(error: string, status = 400): NextResponse {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function route(
  handler: () => Promise<NextResponse> | NextResponse,
): Promise<NextResponse> {
  try {
    return await handler();
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    // Server-side log for debugging; the client only sees a generic message.
    console.error("[api]", e);
    return fail(message, 500);
  }
}
