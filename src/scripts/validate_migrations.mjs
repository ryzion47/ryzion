/**
 * Two checks over supabase/migrations/:
 *
 * 1. Every file parses under the real PostgreSQL grammar.
 * 2. Every file authored from TRANSACTION_REQUIRED_AFTER onwards is wrapped in
 *    a single top-level BEGIN/COMMIT.
 *
 * Exits non-zero if either fails.
 *
 * Why (1) exists: 20260722130000_superadmin_tables.sql shipped with six
 * statements reading `CREATE POLICY ... ON <table> ALL USING (...)`. Postgres
 * requires `FOR ALL`. The file could never be applied in any environment, which
 * went undetected for two weeks and left the live schema 13 migrations behind
 * the repo. This check would have caught it in seconds.
 *
 * Why (2) exists (TODO-18): a multi-statement migration without a transaction
 * leaves the schema half-applied when statement 7 of 12 fails, and there is no
 * point-in-time restore on the FREE tier to undo it.
 *
 * Why it is not retroactive: 48 of the 61 files predating this check are already
 * applied in every environment. Rewriting them changes nothing live, and each
 * edit risks the generated 05-REBUILD-from-scratch.sql, which is the disaster
 * recovery path. So the rule binds new work only, and the legacy set is left
 * alone deliberately rather than by oversight.
 *
 *   node src/scripts/validate_migrations.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initPgQuery from "pg-query-emscripten";

/** Files with a version strictly greater than this must be transactional.
 *  It is the newest migration that existed when the rule was introduced. */
const TRANSACTION_REQUIRED_AFTER = "20260810000000";

/** Statements Postgres refuses to run inside a transaction block. A migration
 *  needing one of these opts out with `-- no-transaction: <reason>`. */
const NON_TRANSACTIONAL =
  /\b(CREATE|DROP)\s+INDEX\s+CONCURRENTLY\b|\bVACUUM\b|\bCREATE\s+DATABASE\b/i;

/** Strip comments and string/dollar-quoted bodies so BEGIN inside a function
 *  body is not mistaken for transaction control. */
function topLevelControlKeywords(sql) {
  const withoutDollarQuotes = sql.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, "''");
  const withoutComments = withoutDollarQuotes
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*--.*$/gm, "");
  return [...withoutComments.matchAll(/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/gim)].map((m) =>
    m[1].toUpperCase(),
  );
}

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
let unwrapped = 0;
let legacy = 0;

/** Check 2 — transaction wrapping. Returns a problem string, or null. */
function transactionProblem(file, sql) {
  const version = file.split("_")[0];
  if (version <= TRANSACTION_REQUIRED_AFTER) {
    legacy++;
    return null;
  }

  const optOut = sql.match(/^\s*--\s*no-transaction:\s*(.+)$/im);
  const needsOptOut = NON_TRANSACTIONAL.test(sql.replace(/^\s*--.*$/gm, ""));

  if (optOut) {
    if (!optOut[1].trim()) return "`-- no-transaction:` needs a reason after the colon";
    if (!needsOptOut) {
      return "declares `-- no-transaction:` but contains nothing that requires it";
    }
    return null;
  }

  if (needsOptOut) {
    return "contains a statement Postgres cannot run in a transaction — add `-- no-transaction: <reason>`";
  }

  const control = topLevelControlKeywords(sql);
  if (control.length === 0) return "no top-level BEGIN; / COMMIT;";
  if (control[0] !== "BEGIN") return `starts with ${control[0]}; expected BEGIN;`;
  if (control[control.length - 1] !== "COMMIT") return "does not end with COMMIT;";
  if (control.filter((k) => k === "BEGIN").length !== 1) {
    return `found ${control.filter((k) => k === "BEGIN").length} top-level BEGIN; expected exactly 1`;
  }
  if (control.filter((k) => k === "COMMIT").length !== 1) {
    return `found ${control.filter((k) => k === "COMMIT").length} top-level COMMIT; expected exactly 1`;
  }
  return null;
}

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
    const problem = transactionProblem(file, sql);
    if (problem) {
      unwrapped++;
      console.error(`FAIL  ${file}`);
      console.error(`        not transactional: ${problem}`);
    } else {
      console.log(`ok    ${file}  (${(result.parse_tree.stmts || []).length} statements)`);
    }
  }
}

console.log("");
if (failed) {
  console.error(`${failed} of ${files.length} migration file(s) failed to parse.`);
  process.exit(1);
}
if (unwrapped) {
  console.error(
    `${unwrapped} migration file(s) newer than ${TRANSACTION_REQUIRED_AFTER} are not wrapped in a transaction.`,
  );
  console.error("A partial failure would leave the schema half-applied, with no PITR to undo it.");
  process.exit(1);
}
console.log(`All ${files.length} migration files parse cleanly.`);
console.log(
  `Transactions: ${files.length - legacy} checked, ${legacy} legacy file(s) predating ${TRANSACTION_REQUIRED_AFTER} exempt.`,
);
