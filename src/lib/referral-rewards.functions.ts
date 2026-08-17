import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isRewardDue, rewardsRemaining, computeExtension, REWARD_HOLD_DAYS } from "@/lib/referral";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Referral reward worker + clawback.
 *
 * `processReferralRewards` grants the referrer their free months once a converted referral's
 * hold has elapsed — but ONLY if the referrer is an active paying customer (there must be a
 * subscription to extend). `voidReferral` claws a referral back and, if months were already
 * granted, shortens the referrer's renewal by the same amount.
 *
 * Both are superadmin-gated for a scheduled job or operator to call — there is no cron in
 * this repo yet. Money-correctness rests on the conditional status transition
 * (`WHERE status='converted'`): only the run that flips the row extends the subscription and
 * logs it, so retries/concurrency never double-grant.
 */

async function assertSuperAdmin(context: { supabase: any; userId: string; realUserId?: string }) {
  const checkUserId = context.realUserId || context.userId;
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: checkUserId,
    _role: "superadmin",
  });
  if (error || !data) throw new Error("Forbidden — Platform Administration access required");
}

/** The referrer's active-paid subscription, or null. Free/trial/absent → not eligible to
 *  earn months (there is nothing to extend). */
async function payingSubscription(admin: any, orgId: string | null) {
  if (!orgId) return null;
  const { data } = await admin
    .from("subscriptions")
    .select("id, plan, status, renews_at")
    .eq("studio_id", orgId)
    .maybeSingle();
  if (!data) return null;
  const plan = String(data.plan ?? "").toUpperCase();
  const active = String(data.status ?? "").toLowerCase() === "active";
  if (!active || plan === "FREE" || plan === "") return null;
  return data;
}

export const processReferralRewards = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const now = new Date();

    const cutoff = new Date(now.getTime() - REWARD_HOLD_DAYS * 86_400_000).toISOString();
    const { data: due, error } = await admin
      .from("referrals")
      .select(
        "id, referrer_user_id, referrer_org_id, reward_months_referrer, converted_at, referee_plan",
      )
      .eq("status", "converted")
      .lte("converted_at", cutoff);
    if (error) throw new Error(error.message);

    let rewarded = 0;
    let skippedCap = 0;
    let skippedNotPaying = 0;
    const rewardedByReferrer = new Map<string, number>();

    for (const r of (due ?? []) as any[]) {
      if (!isRewardDue(r.converted_at, now)) continue;
      const months = Number(r.reward_months_referrer ?? 0);
      if (months <= 0) continue;

      // Per-referrer cap — count already-rewarded once, then track this run's grants.
      if (!rewardedByReferrer.has(r.referrer_user_id)) {
        const { count } = await admin
          .from("referrals")
          .select("id", { count: "exact", head: true })
          .eq("referrer_user_id", r.referrer_user_id)
          .eq("status", "rewarded");
        rewardedByReferrer.set(r.referrer_user_id, count ?? 0);
      }
      if (rewardsRemaining(rewardedByReferrer.get(r.referrer_user_id)!) <= 0) {
        skippedCap++;
        continue;
      }

      // Must be paying to earn — there has to be a subscription to extend.
      const sub = await payingSubscription(admin, r.referrer_org_id);
      if (!sub) {
        skippedNotPaying++;
        continue;
      }

      // The idempotency guard: flip only if still `converted`. If another run took it,
      // `updated` is empty and we neither extend nor log.
      const { data: updated } = await admin
        .from("referrals")
        .update({ status: "rewarded", updated_at: now.toISOString() })
        .eq("id", r.id)
        .eq("status", "converted")
        .select("id")
        .maybeSingle();
      if (!updated) continue;

      // Extend the subscription from the END of the current term, and log the delta.
      const { oldRenewsAt, newRenewsAt } = computeExtension(sub.renews_at, months, now);
      await admin
        .from("subscriptions")
        .update({ renews_at: newRenewsAt, updated_at: now.toISOString() })
        .eq("id", sub.id);

      await admin.from("referral_rewards_log").insert({
        referral_id: r.id,
        recipient_user_id: r.referrer_user_id,
        recipient_org_id: r.referrer_org_id,
        recipient_role: "referrer",
        plan_at_reward: sub.plan,
        months_added: months,
        old_renews_at: oldRenewsAt,
        new_renews_at: newRenewsAt,
      });

      await bumpMonthsEarned(admin, r.referrer_user_id, months);
      rewardedByReferrer.set(r.referrer_user_id, rewardedByReferrer.get(r.referrer_user_id)! + 1);
      rewarded++;
    }

    return { ok: true, rewarded, skippedCap, skippedNotPaying, considered: (due ?? []).length };
  });

/**
 * Void a referral (refund / chargeback / abuse). If months were already granted, shorten the
 * referrer's renewal back by the same amount and log the reversal. Idempotent: a referral
 * already void is left alone.
 */
export const voidReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ referralId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const now = new Date();

    const { data: before } = await admin
      .from("referrals")
      .select("id, status, referrer_user_id, referrer_org_id, reward_months_referrer")
      .eq("id", data.referralId)
      .maybeSingle();
    if (!before) throw new Error("Referral not found");
    if (before.status === "void") return { ok: true, alreadyVoid: true };

    const wasRewarded = before.status === "rewarded";
    const { data: voided } = await admin
      .from("referrals")
      .update({ status: "void", updated_at: now.toISOString() })
      .eq("id", data.referralId)
      .neq("status", "void")
      .select("id")
      .maybeSingle();
    if (!voided) return { ok: true, alreadyVoid: true };

    let reversedMonths = 0;
    const months = Number(before.reward_months_referrer ?? 0);
    if (wasRewarded && months > 0 && before.referrer_org_id) {
      const { data: sub } = await admin
        .from("subscriptions")
        .select("id, plan, renews_at")
        .eq("studio_id", before.referrer_org_id)
        .maybeSingle();
      if (sub?.renews_at) {
        // Reverse: subtract the same months (negative extension).
        const { oldRenewsAt, newRenewsAt } = computeExtension(sub.renews_at, -months, now);
        await admin
          .from("subscriptions")
          .update({ renews_at: newRenewsAt, updated_at: now.toISOString() })
          .eq("id", sub.id);
        await admin.from("referral_rewards_log").insert({
          referral_id: before.id,
          recipient_user_id: before.referrer_user_id,
          recipient_org_id: before.referrer_org_id,
          recipient_role: "referrer",
          plan_at_reward: sub.plan,
          months_added: -months,
          old_renews_at: oldRenewsAt,
          new_renews_at: newRenewsAt,
        });
        await bumpMonthsEarned(admin, before.referrer_user_id, -months);
        reversedMonths = months;
      }
    }

    return { ok: true, reversedMonths };
  });

/** Adjust a referrer's lifetime total_months_earned (read-modify-write; analytics only). */
async function bumpMonthsEarned(admin: any, userId: string, delta: number): Promise<void> {
  const { data } = await admin
    .from("referral_codes")
    .select("id, total_months_earned")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data?.id) return;
  const next = Math.max(0, Number(data.total_months_earned ?? 0) + delta);
  await admin
    .from("referral_codes")
    .update({ total_months_earned: next, updated_at: new Date().toISOString() })
    .eq("id", data.id);
}
