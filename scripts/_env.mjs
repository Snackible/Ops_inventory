// Load .env.local (then .env) for the standalone scripts, the same files Next uses.
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

export function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.",
    );
    process.exit(1);
  }
  return url;
}

// Split a .sql file into individual statements. The M0 migrations use plain DDL
// with no dollar-quoted bodies, so splitting on ';' after stripping -- comments
// is enough. Keep migrations simple so this stays true.
export function splitStatements(sqlText) {
  return sqlText
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
