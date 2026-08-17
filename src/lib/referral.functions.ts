import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  generateReferralCode,
  isValidReferralCodeFormat,
  isSelfReferral,
  isQualifyingPurchase,
  monthsForTier,
} from "@/lib/referral";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Referral — code issuance and the attribution/conversion helpers the signup path calls.
 * The reward worker and clawback live in referral-rewards.functions.ts.
 *
 * Every write here is service-role (supabaseAdmin): months and rewards must never be
 * forgeable from the client, which is why the tables grant only SELECT to authenticated.
 */

/** The caller's active referral code + their funnel counters, minting one on first ask. */
export const getOrCreateReferralCode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const userId = context.userId;

    const { data: profile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const orgId = profile?.current_organization_id ?? null;

    const { data: existing } = await admin
      .from("referral_codes")
      .select("code, clicks_count, signups_count, conversions_count, total_months_earned")
      .eq("user_id", userId)
      .maybeSingle();
    if (existing?.code) return existing;

    // org_id is NOT NULL in the schema, so a code cannot be minted before the user has a
    // workspace. Surface that rather than failing on the DB constraint.
    if (!orgId) throw new Error("Finish setting up your studio before generating a referral code.");

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateReferralCode();
      const { data, error } = await admin
        .from("referral_codes")
        .insert({ user_id: userId, org_id: orgId, code })
        .select("code, clicks_count, signups_count, conversions_count, total_months_earned")
        .maybeSingle();
      if (!error && data?.code) return data;
      if (error && (error as any).code === "23505") {
        // Lost the race on uq_referral_user, or a code-string clash. Re-read our own row.
        const { data: winner } = await admin
          .from("referral_codes")
          .select("code, clicks_count, signups_count, conversions_count, total_months_earned")
          .eq("user_id", userId)
          .maybeSingle();
        if (winner?.code) return winner;
        continue;
      }
      if (error) throw new Error(error.message);
    }
    throw new Error("Could not allocate a referral code, please retry.");
  });

/** Resolve a code to its owner + row id, or null. */
export async function resolveReferralCode(
  admin: any,
  code: string | null | undefined,
): Promise<{ codeId: string; referrerId: string; referrerOrgId: string | null } | null> {
  const c = String(code ?? "")
    .trim()
    .toUpperCase();
  if (!isValidReferralCodeFormat(c)) return null;
  const { data } = await admin
    .from("referral_codes")
    .select("id, user_id, org_id")
    .eq("code", c)
    .eq("is_active", true)
    .maybeSingle();
  if (!data?.user_id) return null;
  return { codeId: data.id, referrerId: data.user_id, referrerOrgId: data.org_id ?? null };
}

/**
 * Record a referred signup. Creates the `referrals` row at `pending_trial` and bumps the
 * code's signups_count. Idempotent by UNIQUE(referee_user_id): a retried signup collapses.
 * Self-referral is refused. Safe to call for any signup that used a code.
 */
export async function attributeReferral(
  admin: any,
  args: {
    codeId: string;
    referrerId: string;
    referrerOrgId: string | null;
    refereeId: string;
    refereeOrgId: string | null;
  },
): Promise<void> {
  if (isSelfReferral(args.referrerId, args.refereeId)) return;
  const { error } = await admin.from("referrals").insert({
    referral_code_id: args.codeId,
    referrer_user_id: args.referrerId,
    referrer_org_id: args.referrerOrgId,
    referee_user_id: args.refereeId,
    referee_org_id: args.refereeOrgId,
    status: "pending_trial",
  });
  if (error && (error as any).code === "23505") return; // already attributed — fine
  if (error) {
    console.error("[referral] attribute failed:", (error as any).message);
    return;
  }
  await bumpCodeCounter(admin, args.codeId, "signups_count");
}

/**
 * Move a referral to `converted` once the referee has bought a QUALIFYING annual plan.
 * Computes the referrer's months from the referee's tier and records the referee's paid
 * amount. No reward is granted here — the worker does that after the hold. Idempotent: only
 * transitions a row still in `pending_trial`.
 */
export async function convertReferral(
  admin: any,
  args: {
    refereeId: string;
    refereePlan: string;
    refereeBilling: string;
    refereePaidAmount: number;
  },
): Promise<void> {
  if (!isQualifyingPurchase(args.refereeBilling)) return; // monthly/free never converts
  const months = monthsForTier(args.refereePlan);

  const { data: updated } = await admin
    .from("referrals")
    .update({
      status: "converted",
      referee_plan: args.refereePlan,
      referee_billing: args.refereeBilling,
      referee_paid_amount: args.refereePaidAmount,
      reward_months_referrer: months,
      converted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("referee_user_id", args.refereeId)
    .eq("status", "pending_trial")
    .select("referral_code_id")
    .maybeSingle();

  if (updated?.referral_code_id) {
    await bumpCodeCounter(admin, updated.referral_code_id, "conversions_count");
  }
}

/** Increment a counter on referral_codes (read-modify-write; these are advisory analytics,
 *  so a lost race just under-counts, never corrupts a reward). */
async function bumpCodeCounter(admin: any, codeId: string, column: string): Promise<void> {
  const { data } = await admin.from("referral_codes").select(column).eq("id", codeId).maybeSingle();
  const current = Number((data as any)?.[column] ?? 0);
  await admin
    .from("referral_codes")
    .update({ [column]: current + 1, updated_at: new Date().toISOString() })
    .eq("id", codeId);
}
