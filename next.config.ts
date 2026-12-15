import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Without this, Next treats every page here as "dynamic" (none are statically
    // generated — they all read the DB per request) and refetches on every single
    // navigation, even clicking straight back to a tab you were just on a moment
    // ago: the page blanks to its loading skeleton and reloads from the server.
    // This lets a recently-visited page reuse what's already on screen for a
    // short window instead. Any write (inward, pack, QC, etc.) still calls
    // router.refresh() on success, which bypasses this cache and forces a fresh
    // fetch — so this does not risk showing stale data after an action.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
};

export default nextConfig;
