// What the superadmin console says about the platform's own wiring. Every value here is read from
// configuration at request time; none of it is a fixed claim. The console used to print
// "Production Services Active", "Razorpay Connected (Production)" and a whole Operations tab of
// invented numbers (12 workers, 4% CPU, last backup 3.2 GB) on every environment, including a
// local build against the dev database (QA 31 Dec, ISSUE-091 / ISSUE-093).

import type { AppEnv } from "./env";

export type PaymentsMode = "live" | "test" | "configured" | "not_configured";

/** Razorpay's mode from the key id's prefix. Only the mode leaves the server, never the key. */
export function razorpayMode(
  keyId: string | null | undefined,
  keySecret: string | null | undefined,
): PaymentsMode {
  const id = String(keyId ?? "").trim();
  if (!id || !String(keySecret ?? "").trim()) return "not_configured";
  if (id.startsWith("rzp_live_")) return "live";
  if (id.startsWith("rzp_test_")) return "test";
  return "configured";
}

export const PAYMENTS_MODE_LABEL: Record<PaymentsMode, string> = {
  live: "Connected (live keys)",
  test: "Connected (test keys)",
  configured: "Connected",
  not_configured: "Not configured",
};

export const APP_ENV_LABEL: Record<AppEnv, string> = {
  production: "Production",
  staging: "Staging",
  development: "Development",
};

export type PlatformStatus = {
  env: AppEnv;
  database: { ok: boolean; ms: number };
  payments: PaymentsMode;
  storage: { provider: string; configured: boolean };
};
