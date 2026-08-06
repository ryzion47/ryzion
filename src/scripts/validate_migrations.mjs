/**
 * Parse every file in supabase/migrations/ with the real PostgreSQL grammar.
 * Exits non-zero on the first syntax error.
 *
 * Why this exists: 20260722130000_superadmin_tables.sql shipped with six
 * statements reading `CREATE POLICY ... ON <table> ALL USING (...)`. Postgres
 * requires `FOR ALL`. The file could never be applied in any environment, which
 * went undetected for two weeks and left the live schema 13 migrations behind
 * the repo. This check would have caught it in seconds.
 *
 *   node src/scripts/validate_migrations.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initPgQuery from "pg-query-emscripten";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dir = path.join(root, "supabase", "migrations");

if (!fs.existsSync(dir)) {
  console.log("no supabase/migrations/ directory — nothing to validate");
  process.exit(0);
}

const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

let failed = 0;

for (const file of files) {
  const sql = fs.readFileSync(path.join(dir, file), "utf-8");
  // A fresh instance per file: the WASM parser aborts rather than returning an
  // error object on some malformed input, which would poison later parses.
  const pg = await initPgQuery();
  let result;
  try {
    result = pg.parse(sql);
  } catch (e) {
    failed++;
    console.error(`FAIL  ${file}`);
    console.error(`        parser aborted: ${String(e).slice(0, 200)}`);
    continue;
  }
  if (result.error) {
    failed++;
    const pos = result.error.cursorpos ?? 0;
    console.error(`FAIL  ${file}`);
    console.error(`        ${result.error.message}`);
    console.error(`        near: ${JSON.stringify(sql.slice(Math.max(0, pos - 70), pos + 30))}`);
  } else {
    console.log(`ok    ${file}  (${(result.parse_tree.stmts || []).length} statements)`);
  }
}

console.log("");
if (failed) {
  console.error(`${failed} of ${files.length} migration file(s) failed to parse.`);
  process.exit(1);
}
console.log(`All ${files.length} migration files parse cleanly.`);
