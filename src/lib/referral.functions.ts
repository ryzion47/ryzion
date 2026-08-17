import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateReferralCode, isValidReferralCodeFormat } from "@/lib/referral-code";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Referral phase 2a — code issuance and the server-side resolve/stage helpers the signup
 * path uses. The reward/credit machinery (2b) is intentionally not here.
 */

/**
 * The caller's active referral code, minting one on first ask (every account gets one).
 *
 * Idempotent and race-safe: the UNIQUE partial index (one active code per user) means a
 * concurrent double-create collapses to a single row, and a code-string collision retries.
 */
export const getOrCreateReferralCode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const userId = context.userId;

    const { data: existing } = await admin
      .from("referral_codes")
      .select("code")
      .eq("user_id", userId)
      .eq("active", true)
      .maybeSingle();
    if (existing?.code) return { code: existing.code as string };

    // Try a few times: a code-string clash (UNIQUE(code)) or a lost race for the
    // one-active-code-per-user index both surface as 23505 — re-read and return the winner.
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateReferralCode();
      const { data, error } = await admin
        .from("referral_codes")
        .insert({ user_id: userId, code })
        .select("code")
        .maybeSingle();
      if (!error && data?.code) return { code: data.code as string };
      if (error && (error as any).code === "23505") {
        const { data: winner } = await admin
          .from("referral_codes")
          .select("code")
          .eq("user_id", userId)
          .eq("active", true)
          .maybeSingle();
        if (winner?.code) return { code: winner.code as string };
        continue; // code-string clash — new code next loop
      }
      if (error) throw new Error(error.message);
    }
    throw new Error("Could not allocate a referral code, please retry.");
  });

/**
 * Resolve a code to its referrer, or null. Cheap format pre-filter before the DB hit.
 * Returns null for unknown/inactive codes so the caller treats them as "no referral".
 */
export async function resolveReferrerByCode(
  admin: any,
  code: string | null | undefined,
): Promise<{ referrerId: string; code: string } | null> {
  const c = String(code ?? "")
    .trim()
    .toUpperCase();
  if (!isValidReferralCodeFormat(c)) return null;
  const { data } = await admin
    .from("referral_codes")
    .select("user_id, code")
    .eq("code", c)
    .eq("active", true)
    .maybeSingle();
  if (!data?.user_id) return null;
  return { referrerId: data.user_id as string, code: data.code as string };
}

/** A referee is only genuinely referred by someone else. */
export function isSelfReferral(referrerId: string, refereeId: string): boolean {
  return referrerId === refereeId;
}

/**
 * Stage the attribution row at signup completion.
 *
 * `qualified`, not `pending`: this runs INSIDE completeStudioSignup, which only reaches here
 * after the referee's payment is signature-verified — so the paid conversion has already
 * happened and the 7-day reward hold starts now (qualified_at). The reward worker (2b) moves
 * qualified → rewarded once the hold elapses. `pending` stays in the enum for a future flow
 * that attributes before payment (e.g. a free referee who upgrades later).
 *
 * Idempotent by UNIQUE(referee_id): a duplicate insert (a retried signup) collapses instead
 * of creating a second attribution, so 23505 is swallowed.
 */
export async function stageReferral(
  admin: any,
  args: {
    code: string;
    referrerId: string;
    refereeId: string;
    refereeDiscount: number;
    refereeOrderId?: string | null;
  },
): Promise<void> {
  if (isSelfReferral(args.referrerId, args.refereeId)) return;
  const { error } = await admin.from("referrals").insert({
    code: args.code,
    referrer_id: args.referrerId,
    referee_id: args.refereeId,
    status: "qualified",
    qualified_at: new Date().toISOString(),
    referee_discount: args.refereeDiscount,
    referee_order_id: args.refereeOrderId ?? null,
  });
  // 23505 = the referee already has a referral row; that is the correct end state, not an error.
  if (error && (error as any).code !== "23505") {
    console.error("[referral] stage failed:", (error as any).message);
  }
}
