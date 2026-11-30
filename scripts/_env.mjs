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

// Split a .sql file into individual statements. Strips whole-line -- comments,
// then splits on ';' that are NOT inside a single-quoted string, so semicolons in
// seed data (e.g. "Dip only; sticks come from a BS batch") don't break a statement.
// Handles '' as an escaped quote. Does not support dollar-quoted bodies ($$...$$);
// keep migrations to plain DDL + INSERTs so that stays unnecessary.
export function splitStatements(sqlText) {
  const text = sqlText
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const statements = [];
  let cur = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      cur += ch;
      if (ch === "'") {
        if (text[i + 1] === "'") {
          cur += "'";
          i++;
        } else {
          inStr = false;
        }
      }
    } else if (ch === "'") {
      inStr = true;
      cur += ch;
    } else if (ch === ";") {
      if (cur.trim()) statements.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) statements.push(cur.trim());
  return statements;
}
