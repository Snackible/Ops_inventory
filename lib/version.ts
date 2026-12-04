import pkg from "../package.json";

// package.json's version is the single source of truth — bump it (semver)
// in the same commit as a notable change, and add a line to CHANGELOG.md.
// The commit short-sha comes from Vercel's build-time env var, so a local
// dev server just shows "dev" instead.
export const APP_VERSION = pkg.version;
export const APP_COMMIT = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7) || "dev";
