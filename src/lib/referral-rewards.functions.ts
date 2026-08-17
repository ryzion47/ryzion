import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { computeExtension } from "@/lib/referral";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Referral reward trigger + clawback.
 *
 * The reward payout itself is the Postgres function public.process_referral_rewards(), run
 * daily by pg_cron and exposed here as a superadmin manual trigger — one implementation for
 * both. `voidReferral` claws a referral back and, if months were already granted, shortens the
 * referrer's renewal by the same amount. Both are superadmin-gated.
 */

async function assertSuperAdmin(context: { supabase: any; userId: string; realUserId?: string }) {
  const checkUserId = context.realUserId || context.userId;
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: checkUserId,
    _role: "superadmin",
  });
  if (error || !data) throw new Error("Forbidden — Platform Administration access required");
}

/**
 * Superadmin manual trigger for the reward worker.
 *
 * The logic lives in ONE place — the atomic Postgres function public.process_referral_rewards()
 * (migration 20260820000000), which pg_cron also runs daily. This server function just invokes
 * it, so the app and the scheduler can never drift. The function's EXECUTE right is service-role
 * only, which is exactly the identity supabaseAdmin uses.
 */
export const processReferralRewards = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any).rpc("process_referral_rewards");
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      rewarded: row?.rewarded ?? 0,
      skippedCap: row?.skipped_cap ?? 0,
      skippedNotPaying: row?.skipped_not_paying ?? 0,
    };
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
