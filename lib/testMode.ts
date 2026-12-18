import { cookies } from "next/headers";

// "Test mode" is a per-browser switch (a cookie) in the app header. While it is
// on, anything created gets is_test = true, so it can be kept out of the
// analytics and deleted later in one go. Outside a request (scripts, seeds)
// there is no cookie, so nothing is ever flagged by accident.

export const TEST_MODE_COOKIE = "ops_test_mode";

export async function isTestMode(): Promise<boolean> {
  try {
    return (await cookies()).get(TEST_MODE_COOKIE)?.value === "1";
  } catch {
    return false;
  }
}
