/**
 * Generate supabase/maintenance/05-REBUILD-from-scratch.sql — a single file that
 * takes an empty or half-migrated project to the exact schema this repo expects.
 *
 * Why generate rather than hand-maintain: supabase/all_migrations.sql was written
 * by hand and silently fell 17 migrations behind (38 of 55). A generated file
 * cannot drift, because regenerating is the only way to change it.
 *
 * The output is for the Supabase SQL editor. That matters because production
 * lives in a different Supabase account with no CLI link, and pasting SQL is the
 * one path that needs no credentials on this machine.
 *
 *   node src/scripts/build_rebuild_sql.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initPgQuery from "pg-query-emscripten";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");
const maintenanceDir = path.join(root, "supabase", "maintenance");
const outFile = path.join(maintenanceDir, "05-REBUILD-from-scratch.sql");

/**
 * Strip standalone BEGIN;/COMMIT; lines. The maintenance fixes are written to be
 * run on their own, so each wraps itself in a transaction. Embedded here, that
 * inner COMMIT would close the OUTER transaction early and every statement after
 * it would run unprotected — a failure at migration 40 would leave a half-built
 * schema instead of rolling back.
 */
function stripTransactionControl(sql) {
  // Only strip at the TOP LEVEL. A naive line filter also eats the `END;` that
  // terminates a PL/pgSQL body, which silently produced
  //   AS $$ BEGIN ... RETURN NEW; $$
  // for tg_set_organization_id — a function missing its terminator. That cannot
  // be caught by parsing, because Postgres treats a dollar-quoted body as an
  // opaque string until it compiles it at execution time. It failed with
  // "syntax error at end of input" only when actually run.
  const insideDollarQuote = new Array(sql.length).fill(false);
  const tagRe = /\$([A-Za-z_][A-Za-z0-9_]*)?\$/g;
  let openTag = null;
  let cursor = 0;
  let m = tagRe.exec(sql);
  while (m !== null) {
    const tag = m[0];
    if (openTag === null) {
      openTag = tag;
      cursor = m.index;
    } else if (tag === openTag) {
      insideDollarQuote.fill(true, cursor, m.index + tag.length);
      openTag = null;
    }
    m = tagRe.exec(sql);
  }

  const out = [];
  let pos = 0;
  for (const line of sql.split("\n")) {
    const isControl = /^\s*(BEGIN|COMMIT|END)\s*;\s*$/i.test(line);
    if (!isControl || insideDollarQuote[pos]) out.push(line);
    pos += line.length + 1;
  }
  return out.join("\n");
}

const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const versions = files.map((f) => f.split("_")[0]);
const duplicates = versions.filter((v, i) => versions.indexOf(v) !== i);
if (duplicates.length) {
  console.error(`Duplicate migration versions: ${[...new Set(duplicates)].join(", ")}`);
  console.error("schema_migrations.version is a primary key — fix before generating.");
  process.exit(1);
}

/**
 * Find every object the migrations create OUTSIDE the public schema.
 *
 * `DROP SCHEMA public CASCADE` cannot reach these, so they survive a rebuild and
 * the migration's bare CREATE then fails with 42710 "already exists" — which is
 * exactly what happened on the first production attempt, on
 * `CREATE POLICY "owner reads ryzion-media" ON storage.objects`.
 *
 * Discovered by scanning rather than hardcoded, so a future migration that adds
 * another storage policy cannot silently reintroduce the same failure.
 */
function findCrossSchemaObjects(sqlByFile) {
  const policies = new Map();
  const triggers = new Map();
  for (const sql of sqlByFile) {
    const stripped = sql.replace(/^\s*--.*$/gm, "");
    for (const m of stripped.matchAll(
      /CREATE\s+POLICY\s+"([^"]+)"\s+ON\s+([a-z_]+)\.([a-z_]+)/gi,
    )) {
      if (m[2].toLowerCase() !== "public") policies.set(`${m[1]}|${m[2]}.${m[3]}`, m);
    }
    for (const m of stripped.matchAll(
      /CREATE\s+TRIGGER\s+(\w+)\s+[\s\S]{0,120}?\s+ON\s+([a-z_]+)\.([a-z_]+)/gi,
    )) {
      if (m[2].toLowerCase() !== "public") triggers.set(`${m[1]}|${m[2]}.${m[3]}`, m);
    }
  }
  return { policies: [...policies.values()], triggers: [...triggers.values()] };
}

const migrationSql = files.map((f) => fs.readFileSync(path.join(migrationsDir, f), "utf-8"));
const cross = findCrossSchemaObjects(migrationSql);

// Group the drops by relation so each set can sit behind one existence check.
const byRelation = new Map();
for (const m of cross.policies) {
  const rel = `${m[2]}.${m[3]}`;
  if (!byRelation.has(rel)) byRelation.set(rel, []);
  byRelation.get(rel).push(`DROP POLICY IF EXISTS "${m[1]}" ON ${rel};`);
}
for (const m of cross.triggers) {
  const rel = `${m[2]}.${m[3]}`;
  if (!byRelation.has(rel)) byRelation.set(rel, []);
  byRelation.get(rel).push(`DROP TRIGGER IF EXISTS ${m[1]} ON ${rel};`);
}
const crossByRelation = [...byRelation.entries()];

const parts = [];

parts.push(`-- ============================================================================
-- RYZION · REBUILD FROM SCRATCH
--
-- GENERATED FILE — do not edit by hand.
--   Regenerate: node src/scripts/build_rebuild_sql.mjs
--   Generated:  ${new Date().toISOString().slice(0, 10)} from ${files.length} migrations
--
-- DESTRUCTIVE. Drops the entire public schema and rebuilds it. Everything in
-- public is lost: profiles, organizations, invitation accounts, galleries.
--
-- What SURVIVES: auth.users. Logins are in the auth schema and are not touched,
-- which is why the superadmin seed at the end can find the existing account.
--
-- WHAT IT DOES, in one transaction — any failure rolls the whole thing back and
-- leaves the database exactly as it was:
--   0. Reset the public schema
--   1. All ${files.length} migrations in version order
--   2. Module-access table grants   (no migration covers these)
--   3. Superadmin table grants      (no migration covers these either)
--   4. Anonymous column scoping     (no migration covers this)
--   5. Re-seed profiles + superadmin for surviving auth.users
--   6. Populate CLI migration history so \`supabase db push\` works afterwards
--
-- Run it in the Supabase SQL editor. Read section 5 before you run it.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0 · RESET
-- ============================================================================

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON SCHEMA public TO postgres;
ALTER SCHEMA public OWNER TO postgres;

-- Objects the migrations create outside public. DROP SCHEMA cannot reach these,
-- so they survive the reset and the bare CREATE below would fail with 42710
-- "already exists" — which is what broke the first production run, on
-- "owner reads ryzion-media". Dropping them here makes the rebuild re-runnable.
-- Storage OBJECTS are untouched: this drops access policies, never files.
--
-- Guarded on to_regclass because DROP POLICY IF EXISTS guards the POLICY, not the
-- RELATION: on a project without the storage tables it would still throw
-- "relation storage.objects does not exist". Every Supabase project ships the
-- storage schema, but this file should not depend on that being true.
DO $rebuild_cleanup$
BEGIN
${crossByRelation
  .map(
    ([rel, items]) => `  IF to_regclass('${rel}') IS NOT NULL THEN
${items.map((s) => `    ${s}`).join("\n")}
  END IF;`,
  )
  .join("\n")}
END
$rebuild_cleanup$;
`);

parts.push(`
-- ============================================================================
-- 1 · MIGRATIONS (${files.length} files, version order)
-- ============================================================================
`);

for (const [i, file] of files.entries()) {
  const sql = migrationSql[i];
  parts.push(`
-- ----------------------------------------------------------------------------
-- ${file}
-- ----------------------------------------------------------------------------
${stripTransactionControl(sql).trim()}
`);
}

// All three grant fixes. 04 covers the 6 superadmin tables and is easy to miss:
// superadmin_tables.sql creates them with RLS and policies but zero GRANTs, the
// same blind spot as the module tables in 02. Leaving it out builds a schema
// where every read of pricing_rules/feature_flags/coupon_codes and friends
// returns 42501 — which is what the first version of this generator did.
for (const [n, title, fixFile] of [
  ["2", "MODULE-ACCESS TABLE GRANTS", "02-FIX-module-table-grants.sql"],
  ["3", "SUPERADMIN TABLE GRANTS", "04-FIX-superadmin-table-grants.sql"],
  ["4", "ANONYMOUS COLUMN SCOPING", "01-FIX-anon-column-scope.sql"],
]) {
  const sql = fs.readFileSync(path.join(maintenanceDir, fixFile), "utf-8");
  parts.push(`
-- ============================================================================
-- ${n} · ${title}   (from ${fixFile})
-- ============================================================================
${stripTransactionControl(sql).trim()}
`);
}

parts.push(`
-- ============================================================================
-- 5 · RE-SEED PROFILES AND SUPERADMIN
--
-- Section 0 dropped public.profiles and public.user_roles. The logins in
-- auth.users survived, but the AUTHORITY did not: assertSuperAdmin() calls
-- has_role(), which reads public.user_roles. Without this section you can still
-- sign in and every admin screen answers
-- "Forbidden — Platform Administration access required".
--
-- handle_new_user() only fires on INSERT into auth.users, so it will not
-- backfill accounts that already existed. That is what this does.
--
-- READ THIS BEFORE RUNNING: it grants superadmin to EVERY surviving auth user.
-- That is correct when the project has exactly one account (production had 1).
-- If yours has more, replace the WHERE clause with an explicit address:
--     WHERE u.email = 'you@example.com'
-- ============================================================================

-- user_type and onboarded_at are seeded deliberately. An earlier version of this
-- script wrote only (id, email, full_name), and the result was a superadmin who
-- could sign in but landed on the /app/welcome "How would you like to use
-- Ryzion?" chooser on every visit, because shell.tsx routes on user_type and the
-- onboarding gate reads onboarded_at. Both are NULL after a rebuild since
-- handle_new_user() never fires for accounts that already existed.
-- STUDIO matches how a superadmin is set up on dev. current_organization_id is
-- deliberately left NULL — dev's superadmin has none either, so no organization
-- needs to exist for the console to work.
INSERT INTO public.profiles (id, email, full_name, user_type, onboarded_at)
SELECT u.id,
       u.email,
       COALESCE(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)),
       'STUDIO',
       now()
FROM auth.users u
ON CONFLICT (id) DO UPDATE
  SET user_type    = COALESCE(public.profiles.user_type, EXCLUDED.user_type),
      onboarded_at = COALESCE(public.profiles.onboarded_at, EXCLUDED.onboarded_at);

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'superadmin'::public.app_role
FROM auth.users u
ON CONFLICT (user_id, role) DO NOTHING;
`);

parts.push(`
-- ============================================================================
-- 6 · CLI MIGRATION HISTORY
--
-- Records all ${files.length} migrations as applied. Without this the history is empty
-- and the next \`supabase db push\` tries to replay everything from scratch
-- against the schema it just built.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version TEXT PRIMARY KEY,
  statements TEXT[],
  name TEXT
);

INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
${files.map((f) => `  ('${f.split("_")[0]}', '${f.replace(/'/g, "''")}')`).join(",\n")}
ON CONFLICT (version) DO NOTHING;

COMMIT;

-- ============================================================================
-- VERIFY — run after COMMIT. Expect migrations=${files.length}, superadmins>=1, ungranted=0.
-- (tables is informational — it moves whenever a migration adds one.)
-- ============================================================================
-- select (select count(*) from supabase_migrations.schema_migrations)      as migrations,
--        (select count(*) from pg_tables where schemaname='public')        as tables,
--        (select count(*) from public.user_roles where role='superadmin')  as superadmins,
--        (select count(*) from pg_class c
--           join pg_namespace n on n.oid=c.relnamespace
--          where n.nspname='public' and c.relkind='r'
--            and not exists (select 1 from information_schema.role_table_grants g
--                            where g.table_schema='public' and g.table_name=c.relname
--                              and g.grantee in ('anon','authenticated','service_role')))
--                                                                          as ungranted;
`);

const output = parts.join("\n");

// ---------------------------------------------------------------------------
// Validate before writing. This file gets pasted into a production SQL editor,
// so "it looked right" is not good enough.
//
// Parsed in chunks, not whole: pg-query-emscripten aborts internally on inputs
// this large (~170 KB) with a WASM type error rather than a parse error, so a
// whole-file parse cannot distinguish "too big" from "invalid". Chunks are split
// on the separator comments emitted above, which — unlike a bare ";" — can never
// fall inside a dollar-quoted function body such as has_role's.
// ---------------------------------------------------------------------------
const chunks = output
  .split(/^-- -{20,}$|^-- ={20,}$/m)
  .map((c) => c.replace(/^--.*$/gm, "").trim())
  .filter(Boolean);

if (chunks.length < files.length) {
  console.error(
    `refusing to write: split produced ${chunks.length} chunks, expected > ${files.length}`,
  );
  console.error("the separator format changed and validation would be vacuous");
  process.exit(1);
}

let bad = 0;
for (const [i, chunk] of chunks.entries()) {
  try {
    const pg = await initPgQuery();
    const r = pg.parse(chunk);
    if (r.error) {
      bad++;
      console.error(`FAIL chunk ${i}: ${r.error.message}`);
      console.error(`  ${chunk.slice(0, 140).replace(/\n/g, " ")}`);
    }
  } catch (e) {
    bad++;
    console.error(`ABORT chunk ${i}: ${String(e).slice(0, 90)}`);
  }
}
if (bad) {
  console.error(`\n${bad} chunk(s) failed to parse — not writing.`);
  process.exit(1);
}

// One transaction, or the atomicity promise in the header is a lie.
const begins = (output.match(/^BEGIN;$/gm) || []).length;
const commits = (output.match(/^COMMIT;$/gm) || []).length;
if (begins !== 1 || commits !== 1) {
  console.error(`refusing to write: found ${begins} BEGIN and ${commits} COMMIT, expected 1 each.`);
  console.error("an embedded COMMIT would close the outer transaction and break rollback.");
  process.exit(1);
}

fs.writeFileSync(outFile, output);

console.log(`wrote ${path.relative(root, outFile)}`);
console.log(`  ${files.length} migrations, ${output.split("\n").length} lines`);
console.log(`  ${chunks.length} chunks parse cleanly, 1 BEGIN / 1 COMMIT`);
console.log(`  first: ${files[0]}`);
console.log(`  last:  ${files[files.length - 1]}`);
