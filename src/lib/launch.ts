// Phased launch gating. Creator is live now; Studio goes on sale a few days later.
// Single source of truth so the pricing page, the signup plan picker, and the
// server order-creation guard all agree — and so Studio flips to buyable on its
// own at the launch moment, no redeploy needed.

/** Studio plan goes on sale 8 Oct 2026, 11:36 AM IST. */
export const STUDIO_LAUNCH_TS = Date.parse("2026-10-08T11:36:00+05:30");

/** Human label shown on the "coming soon" states. */
export const STUDIO_LAUNCH_LABEL = "8 Oct · 11:36 AM IST";

/** True once Studio is purchasable. Pass a fixed `now` on the server if needed. */
export function isStudioAvailable(now: number = Date.now()): boolean {
  return Number.isFinite(STUDIO_LAUNCH_TS) && now >= STUDIO_LAUNCH_TS;
}
