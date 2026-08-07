/**
 * Guards the default-deny property of the FREE-trial lock.
 *
 * `requireSupabaseAuth` enforces the lock; `requireSupabaseAuthAllowExpired`
 * skips it. The lock is only worth anything if the second list stays tiny and
 * deliberate, so this asserts the *invariant* rather than any one call site:
 * a new server function is locked unless someone adds it to ALLOWED below and
 * has to justify it in review.
 *
 * This is the check that would have caught QA-001, where enforcement existed
 * but the path around it did not.
 */
import { describe, test, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LIB = join(process.cwd(), "src/lib");
const PERMISSIVE = "requireSupabaseAuthAllowExpired";

/**
 * The only functions allowed to answer after a trial expires. Every one exists
 * so a locked-out user can *stop* being locked out — see the plan, pay for it,
 * record the payment, or render the shell that shows them how.
 */
const ALLOWED = new Set([
  "getTrialStatus",
  "getSubscriptionDetails",
  "createSubscriptionUpgradeOrder",
  "updateSubscriptionPlan",
  "getOnboardingStatus",
]);

type Fn = { file: string; name: string; permissive: boolean };

function serverFunctions(): Fn[] {
  const out: Fn[] = [];
  for (const file of readdirSync(LIB).filter((f) => f.endsWith(".functions.ts"))) {
    const src = readFileSync(join(LIB, file), "utf8");
    // `export const NAME = createServerFn(...)` followed by its .middleware([...])
    const re = /export const (\w+) = createServerFn\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const name = m[1];
      const tail = src.slice(m.index, m.index + 400);
      const mw = /\.middleware\(\[([^\]]*)\]\)/.exec(tail);
      if (!mw) continue;
      out.push({ file, name, permissive: mw[1].includes(PERMISSIVE) });
    }
  }
  return out;
}

describe("FREE-trial lock wiring", () => {
  test("the scanner actually finds server functions", () => {
    // Without this, a broken regex would make every assertion below vacuous.
    const fns = serverFunctions();
    expect(fns.length).toBeGreaterThan(40);
    expect(fns.some((f) => f.name === "createProject")).toBe(true);
    expect(fns.some((f) => f.name === "getTrialStatus")).toBe(true);
  });

  test("only the approved functions bypass the trial lock", () => {
    const bypassing = serverFunctions()
      .filter((f) => f.permissive)
      .filter((f) => !ALLOWED.has(f.name));

    expect(
      bypassing.map((f) => `${f.file}:${f.name}`),
      "these answer after a trial expires but are not on the allowlist",
    ).toEqual([]);
  });

  test("every allowlisted function still exists and is actually permissive", () => {
    const byName = new Map(serverFunctions().map((f) => [f.name, f]));
    for (const name of ALLOWED) {
      const fn = byName.get(name);
      expect(fn, `${name} is allowlisted but no longer exists`).toBeDefined();
      expect(fn!.permissive, `${name} is allowlisted but no longer permissive`).toBe(true);
    }
  });

  test("the workspace data functions are locked", () => {
    const byName = new Map(serverFunctions().map((f) => [f.name, f]));
    for (const name of [
      "listProjects",
      "createProject",
      "createTeamMember",
      "createClientUser",
      "inviteEmployee",
      "getCrmBoard",
    ]) {
      const fn = byName.get(name);
      expect(fn, `${name} not found`).toBeDefined();
      expect(fn!.permissive, `${name} must be behind the trial lock`).toBe(false);
    }
  });
});
