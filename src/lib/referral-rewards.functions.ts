import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  REFERRER_REWARD,
  REWARD_HOLD_DAYS,
  isRewardDue,
  underRewardCap,
} from "@/lib/referral-reward";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Referral reward machinery — phase 2b.
 *
 * `processReferralRewards` pays out qualified referrals whose 7-day hold has elapsed;
 * `voidReferral` claws one back (e.g. on a refund) and reverses any credit already issued.
 * Both are superadmin-gated: a scheduled job runs the worker with an admin token, or an
 * operator triggers it. There is no cron in this repo yet — wiring a schedule is an ops step.
 *
 * Money-correctness rests on ONE guard: the qualified → rewarded transition is a conditional
 * UPDATE (`WHERE status='qualified'`). Only the caller that flips the row writes the credit,
 * so concurrent runs or retries can never double-pay. The credit is written AFTER the
 * transition; a failure there leaves the row rewarded with no ledger line, logged loudly for
 * manual repair — the same fail-loud posture the subscription write path takes.
 */

async function assertSuperAdmin(context: { supabase: any; userId: string; realUserId?: string }) {
  const checkUserId = context.realUserId || context.userId;
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: checkUserId,
    _role: "superadmin",
  });
  if (error || !data) throw new Error("Forbidden — Platform Administration access required");
}

/** Look up a referrer's studio so the credit lands on the right ledger. */
async function referrerStudioId(admin: any, userId: string): Promise<string | null> {
  const { data } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .maybeSingle();
  return data?.current_organization_id ?? null;
}

export const processReferralRewards = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const now = new Date();

    // Candidates: qualified and past the hold. The date filter is a coarse pre-select; the
    // authoritative check is isRewardDue below (same rule, injectable clock, fails closed).
    const cutoff = new Date(now.getTime() - REWARD_HOLD_DAYS * 86_400_000).toISOString();
    const { data: due, error } = await admin
      .from("referrals")
      .select("id, referrer_id, qualified_at")
      .eq("status", "qualified")
      .lte("qualified_at", cutoff);
    if (error) throw new Error(error.message);

    let rewarded = 0;
    let skippedCap = 0;
    const rewardedByReferrer = new Map<string, number>();

    for (const r of (due ?? []) as any[]) {
      if (!isRewardDue(r.qualified_at, now)) continue;

      // Per-referrer cap. Count already-rewarded once per referrer, then account for the ones
      // paid within THIS run so a single batch cannot overshoot the cap.
      if (!rewardedByReferrer.has(r.referrer_id)) {
        const { count } = await admin
          .from("referrals")
          .select("id", { count: "exact", head: true })
          .eq("referrer_id", r.referrer_id)
          .eq("status", "rewarded");
        rewardedByReferrer.set(r.referrer_id, count ?? 0);
      }
      const already = rewardedByReferrer.get(r.referrer_id)!;
      if (!underRewardCap(already)) {
        skippedCap++;
        continue;
      }

      // The idempotency guard: flip only if still qualified. If another run already took it,
      // `updated` is empty and we do NOT write a credit.
      const { data: updated } = await admin
        .from("referrals")
        .update({
          status: "rewarded",
          rewarded_at: now.toISOString(),
          reward_amount: REFERRER_REWARD,
        })
        .eq("id", r.id)
        .eq("status", "qualified")
        .select("id")
        .maybeSingle();
      if (!updated) continue;

      const studioId = await referrerStudioId(admin, r.referrer_id);
      const { error: credErr } = await admin.from("billing_ledgers").insert({
        user_id: r.referrer_id,
        studio_id: studioId,
        amount: REFERRER_REWARD,
        type: "credit",
        description: `Referral reward (referral ${r.id})`,
      });
      if (credErr) {
        // Row is rewarded but the credit line failed — must not vanish silently.
        console.error(`[referral] reward credit failed for ${r.id}:`, credErr.message);
      }
      rewardedByReferrer.set(r.referrer_id, already + 1);
      rewarded++;
    }

    return { ok: true, rewarded, skippedCap, considered: (due ?? []).length };
  });

/**
 * Void a referral (refund / chargeback / abuse). Reverses an already-issued credit with an
 * offsetting debit so the referrer's balance is made whole. Idempotent: a referral already
 * void is left alone, and the reversal only fires on the qualified→void or rewarded→void
 * transition that this call actually performs.
 */
export const voidReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ referralId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: before } = await admin
      .from("referrals")
      .select("id, referrer_id, status, reward_amount")
      .eq("id", data.referralId)
      .maybeSingle();
    if (!before) throw new Error("Referral not found");
    if (before.status === "void") return { ok: true, alreadyVoid: true };

    const { data: voided } = await admin
      .from("referrals")
      .update({ status: "void" })
      .eq("id", data.referralId)
      .neq("status", "void")
      .select("id")
      .maybeSingle();
    if (!voided) return { ok: true, alreadyVoid: true };

    // Reverse the credit only if one was actually issued (it was in `rewarded`).
    let reversed = false;
    if (before.status === "rewarded" && before.reward_amount > 0) {
      const studioId = await referrerStudioId(admin, before.referrer_id);
      const { error: revErr } = await admin.from("billing_ledgers").insert({
        user_id: before.referrer_id,
        studio_id: studioId,
        amount: before.reward_amount,
        type: "debit",
        description: `Referral reward reversed (referral ${before.id})`,
      });
      if (revErr)
        console.error(`[referral] reward reversal failed for ${before.id}:`, revErr.message);
      else reversed = true;
    }

    return { ok: true, reversed };
  });
