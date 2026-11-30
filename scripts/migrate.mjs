// Apply every pending db/migrations/*.sql file in order, tracking what has run in
// a schema_migrations table. Safe to run repeatedly — already-applied files skip.
//
//   npm run db:migrate

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { requireDatabaseUrl, splitStatements } from "./_env.mjs";

const sql = neon(requireDatabaseUrl());
const dir = path.join(process.cwd(), "db", "migrations");

await sql.query(`
  create table if not exists schema_migrations (
    filename text primary key,
    applied_at timestamptz not null default now()
  )
`);

const applied = new Set(
  (await sql.query("select filename from schema_migrations")).map((r) => r.filename),
);

const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

let ran = 0;
for (const file of files) {
  if (applied.has(file)) {
    console.log(`= skip   ${file}`);
    continue;
  }
  const text = await readFile(path.join(dir, file), "utf8");
  for (const stmt of splitStatements(text)) {
    await sql.query(stmt);
  }
  await sql.query("insert into schema_migrations (filename) values ($1)", [file]);
  console.log(`+ applied ${file}`);
  ran += 1;
}

console.log(ran === 0 ? "Up to date." : `Applied ${ran} migration(s).`);
