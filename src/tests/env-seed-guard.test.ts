import { describe, it, expect } from "vitest";
import { normalizeAppEnv, computeDevSeedingAllowed } from "@/lib/env";

/**
 * F1 — environment detection must FAIL CLOSED, and the dev-seeding endpoints must
 * require two independent gates.
 *
 * The seed endpoints (seed-demo plants a known-password superadmin) were protected only
 * by `getAppEnv() !== "development"`, and the old default resolved anything unrecognised
 * — empty, a typo, a trailing space — to "development". A production deploy that forgot
 * or mis-set VITE_APP_ENV therefore ran in development mode with those endpoints live.
 * These tests pin the two properties that close that hole.
 */

describe("normalizeAppEnv — fails closed to production", () => {
  it("resolves the explicit development tokens", () => {
    for (const v of ["development", "dev", "local", "DEVELOPMENT", " Development "]) {
      expect(normalizeAppEnv(v)).toBe("development");
    }
  });

  it("resolves the staging tokens", () => {
    for (const v of ["staging", "stage", "test", "qa"]) {
      expect(normalizeAppEnv(v)).toBe("staging");
    }
  });

  it("resolves explicit production tokens", () => {
    for (const v of ["production", "prod", "live"]) {
      expect(normalizeAppEnv(v)).toBe("production");
    }
  });

  it("treats unset / empty / unknown as PRODUCTION, not development", () => {
    // This is the whole point of the fix: a missing or garbled value must be the
    // least-privileged mode, never the most-privileged.
    for (const v of [undefined, null, "", "   ", "prod ", "developmentt", "prdo", "🤷", "0"]) {
      expect(normalizeAppEnv(v as string | null | undefined)).toBe("production");
    }
  });

  it("never resolves a non-development value to development", () => {
    const samples = [undefined, null, "", "production", "prod", "staging", "qa", "banana"];
    for (const v of samples) {
      if (v === "development") continue;
      expect(normalizeAppEnv(v as string | null | undefined)).not.toBe("development");
    }
  });
});

describe("computeDevSeedingAllowed — both gates required", () => {
  it("allows seeding ONLY with development AND the flag exactly 'true'", () => {
    expect(computeDevSeedingAllowed("development", "true")).toBe(true);
    expect(computeDevSeedingAllowed("development", "TRUE")).toBe(true);
    expect(computeDevSeedingAllowed("development", " true ")).toBe(false); // not trimmed = not enabled
  });

  it("blocks seeding when the environment is not development, whatever the flag", () => {
    for (const env of ["production", "staging"] as const) {
      expect(computeDevSeedingAllowed(env, "true")).toBe(false);
      expect(computeDevSeedingAllowed(env, "TRUE")).toBe(false);
    }
  });

  it("blocks seeding in development when the flag is absent or not 'true'", () => {
    for (const flag of [undefined, null, "", "false", "1", "yes", "on"]) {
      expect(computeDevSeedingAllowed("development", flag as string | null | undefined)).toBe(
        false,
      );
    }
  });

  it("a single misconfiguration cannot open seeding", () => {
    // production env + flag on (someone copied a dev .env) -> still closed
    expect(computeDevSeedingAllowed("production", "true")).toBe(false);
    // dev env + flag off (env mislabelled dev in a deploy) -> still closed
    expect(computeDevSeedingAllowed("development", undefined)).toBe(false);
  });
});
