// TODO-20 — public.user_roles is writable by the service-role client only.
//
// The backlog entry asked for an INSERT policy on user_roles, on the theory that
// RLS was silently refusing writes. Probed against dev on 2026-08-10: a signed-in
// user attempting `insert into user_roles` gets
//
//     42501 permission denied for table user_roles
//
// which is the *table grant*, not RLS — an RLS refusal reads `new row violates
// row-level security policy`. The original migration grants `SELECT` and nothing
// else (20260716183200, line 24), so adding a policy alone would have been inert.
//
// The fix is deliberately NOT to grant writes to `authenticated`. Every write in
// the codebase already goes through `supabaseAdmin`, which bypasses RLS, so the
// grant would buy no functionality — while moving the app's privilege table off a
// hard grant-level lock and onto policy correctness. This repo has shipped a
// permissive policy on exactly that shape before (`FOR INSERT TO authenticated
// WITH CHECK (true)` on notifications, fixed in 20260726080000) and a plan-
// escalation hole on organizations. On user_roles the same slip is instant
// superadmin.
//
// So the lock stays, and these tests hold both halves of it in place: no caller
// may write roles through a user-scoped client, and no migration may quietly
// widen the grant. The bug this replaces — onboarding writing the owner role
// through `context.supabase` and never checking the error, leaving the workspace
// owner with no role — is covered by the first test.
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

/** Everything the app actually ships. `src/scripts` is gitignored throwaway
 *  tooling and the tests themselves describe the forbidden calls on purpose. */
function appSourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "scripts" || entry.name === "tests") continue;
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        out.push(full);
      }
    }
  };
  walk(path.join(ROOT, "src"));
  return out;
}

/** Collapse whitespace so multi-line builder chains match as one string. */
const flatten = (s: string) => s.replace(/\s+/g, " ");

describe("user_roles is service-role-write-only", () => {
  test("no user-scoped client writes to user_roles", () => {
    const offenders: string[] = [];

    for (const file of appSourceFiles()) {
      const flat = flatten(fs.readFileSync(file, "utf-8"));
      // Capture the client the call is made on. Unlike the profiles case this
      // covers server functions too: `context.supabase` is the caller's own
      // RLS-scoped client and hits the same missing grant, which is precisely
      // where the onboarding role bug lived.
      const re =
        /(\w+)\s*\.from\(\s*["']user_roles["']\s*\)\s*\.(insert|upsert|update|delete)\s*\(/g;
      for (const m of flat.matchAll(re)) {
        const client = m[1];
        if (/^(supabaseAdmin|admin)$/.test(client)) continue;
        offenders.push(`${path.relative(ROOT, file)} — ${client}.${m[2]}()`);
      }
    }

    expect(
      offenders,
      `user_roles grants SELECT only; these writes fail with 42501:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  test("no migration grants write access on user_roles to authenticated", () => {
    const dir = path.join(ROOT, "supabase/migrations");
    const offenders: string[] = [];

    for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
      const flat = flatten(fs.readFileSync(path.join(dir, name), "utf-8"));
      const re = /GRANT\s+([A-Z,\s]+?)\s+ON\s+(?:TABLE\s+)?public\.user_roles\s+TO\s+([^;]+);/gi;
      for (const m of flat.matchAll(re)) {
        const privileges = m[1].toUpperCase();
        const grantees = m[2].toLowerCase();
        // service_role is the intended writer and bypasses RLS anyway.
        if (!/\bauthenticated\b|\banon\b/.test(grantees)) continue;
        if (/\b(INSERT|UPDATE|DELETE|TRUNCATE|ALL)\b/.test(privileges)) {
          offenders.push(`${name} — GRANT ${m[1].trim()} ... TO ${m[2].trim()}`);
        }
      }
    }

    expect(
      offenders,
      `writing roles must stay service-role only — see the header of this file:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  test("the scanners actually see their inputs", () => {
    // Without this, a broken walker would make both tests vacuously pass.
    const files = appSourceFiles().map((f) => path.relative(ROOT, f));
    expect(files).toContain("src/lib/onboarding.functions.ts");
    expect(files).toContain("src/lib/auth.functions.ts");
    expect(files.length).toBeGreaterThan(50);

    const migrations = fs
      .readdirSync(path.join(ROOT, "supabase/migrations"))
      .filter((f) => f.endsWith(".sql"));
    expect(migrations.length).toBeGreaterThan(50);
    // The grant this test guards must be present to be guarded.
    const base = fs.readFileSync(
      path.join(
        ROOT,
        "supabase/migrations/20260716183200_3c219f29-70a6-407a-8ad6-3fe72bd735b5.sql",
      ),
      "utf-8",
    );
    expect(base).toContain("GRANT SELECT ON public.user_roles TO authenticated;");
  });
});
