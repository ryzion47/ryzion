// Regression: QA-005 — the one-time invitation signup wrote its profile with
// `supabase.from("profiles").upsert(...)` from the browser, as the freshly
// signed-up user. PostgREST compiles upsert to INSERT ... ON CONFLICT, so it
// asks for INSERT permission even when the row already exists, and
// public.profiles carries no INSERT policy — only "own profile read" (SELECT)
// and "own profile update" (UPDATE). Every signup therefore died on
// `new row violates row-level security policy for table "profiles"`, that raw
// Postgres string was rendered straight into the form, and the user was left
// with an auth account, a trigger-created profile, and no way forward.
//
// The row already exists by then: handle_new_user() creates it inside the
// auth.users insert. Updating it is both sufficient and permitted.
//
// This asserts the invariant rather than the one call site, so the same mistake
// anywhere in browser-executed code fails the suite.
//
// Found by /qa on 2026-08-06
// Report: .gstack/qa-reports/qa-report-localhost-2026-08-06-run2.md
import { describe, test, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

/** Files that ship to the browser. Server functions legitimately use the
 *  service-role client, which bypasses RLS, so they are out of scope. */
function clientSourceFiles(): string[] {
  const roots = [path.join(ROOT, "src/components"), path.join(ROOT, "src/routes")];
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name) && !/\.server\.ts$/.test(entry.name)) out.push(full);
    }
  };
  roots.forEach(walk);
  return out;
}

/** Collapse whitespace so multi-line builder chains match as one string. */
const flatten = (s: string) => s.replace(/\s+/g, " ");

describe("QA-005 — no client-side INSERT into public.profiles", () => {
  test("browser code never upserts or inserts into profiles", () => {
    const offenders: string[] = [];

    for (const file of clientSourceFiles()) {
      const flat = flatten(fs.readFileSync(file, "utf-8"));
      // Capture the client the call is made on. The service-role client bypasses
      // RLS, so server routes upserting profiles through `supabaseAdmin` are
      // correct — src/routes/api/public/seed-demo.ts does exactly that. Only the
      // RLS-scoped browser client is a problem here.
      const re = /(\w+)\s*\.from\(\s*["']profiles["']\s*\)\s*\.(upsert|insert)\s*\(/g;
      for (const m of flat.matchAll(re)) {
        const client = m[1];
        if (/^(supabaseAdmin|admin)$/.test(client)) continue;
        offenders.push(`${path.relative(ROOT, file)} — ${client}.${m[2]}()`);
      }
    }

    expect(
      offenders,
      `profiles has no INSERT policy; these would fail under RLS:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  test("the invitation signup still writes user_type via update", () => {
    const file = path.join(ROOT, "src/components/ryzion-app/signup.tsx");
    const flat = flatten(fs.readFileSync(file, "utf-8"));

    // Guards the other half: dropping the write entirely would leave user_type
    // null, and the account would never resolve as an INVITATION user.
    expect(flat).toMatch(/\.from\(\s*["']profiles["']\s*\)\s*\.update\s*\(/);
    expect(flat).toContain('user_type: "INVITATION"');
  });

  test("the scanner actually sees the signup file", () => {
    // Without this, a broken walker would make the first test vacuously pass.
    const files = clientSourceFiles().map((f) => path.relative(ROOT, f));
    expect(files).toContain("src/components/ryzion-app/signup.tsx");
    expect(files.length).toBeGreaterThan(20);
  });
});
