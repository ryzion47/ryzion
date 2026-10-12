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
  // Paid signup. These became authenticated when /signup started proving the
  // email with a code before charging anything, so the caller is a user who
  // has verified an address and has no subscription at all yet — there is
  // nothing for the trial lock to judge, and refusing them would block the
  // one action that buys a subscription.
  "createStudioSignupOrder",
  "completeStudioSignup",
  // Superadmin-only, and deliberately exempt: both are gated by assertSuperAdmin, and
  // exit-impersonation MUST answer after a trial expires — a superadmin impersonating an
  // expired tenant would otherwise be trapped inside it with no way out. adminCheckAccess is
  // the read that decides whether to show the admin panel at all.
  "adminCheckAccess",
  "adminExitImpersonation",
  // Login-page Google sign-in: a read-only "is this a real account?" check run right after
  // sign-in. Locking it would sign an expired-trial customer straight back out instead of
  // letting them reach the plan page to pay. Returns a boolean, no workspace data.
  "resolveGoogleLogin",
  // Support ticket form: a locked-out (expired-trial) customer is exactly who needs to reach
  // support to get unblocked or pay. Writes only to Zoho Desk, never to workspace data.
  "createSupportTicket",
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
      // Look between the declaration and its `.handler(` — every `.middleware`
      // and `.validator` sits in that span. This used to be a flat 400-character
      // window, which quietly stopped finding the middleware as soon as a
      // function carried a long comment above it: such a function counted as
      // "has no middleware" and was skipped, so a permissive one could be added
      // without this guard ever seeing it.
      const end = src.indexOf(".handler(", m.index);
      const tail = src.slice(m.index, end === -1 ? m.index + 400 : end);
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
