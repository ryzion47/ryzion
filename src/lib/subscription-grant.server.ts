// Server-only: the single place a paid plan is turned into entitlement.
//
// Two things settle a plan payment and they must not diverge:
//   1. The synchronous checkout verify (`updateSubscriptionPlan` in settings.functions.ts),
//      which runs while the browser waits on the Razorpay handler callback.
//   2. The Razorpay webhook (`/api/public/webhooks/razorpay`), which fires from Razorpay's
//      side independently. It is the fallback for when the browser never completes the
//      verify call — the user closed the tab, lost connection, or the app crashed after the
//      money was captured. Without it, a captured payment could leave the workspace locked.
//
// Both call `grantPlanUpgrade`. All writes run as service_role: migration 20260808000000
// deliberately leaves `plan`, `trial_ends_at` and the subscriptions/ledger/history tables
// unwritable by owners, so a user cannot forge the records that document what they paid.

export type PlanBilling = "monthly" | "yearly";

export type GrantPlanInput = {
  userId: string;
  /** "creator" | "studio", any case. Normalised internally. */
  plan: string;
  billing: PlanBilling;
  /** Rupees actually verified/paid — what gets recorded on the subscription and ledger. */
  finalPrice: number;
  /** List price before discount, for the discount column. Defaults to finalPrice. */
  originalPrice?: number;
  founderStatus?: boolean | string | null;
  /** Human reason recorded in history/audit. */
  reason: string;
  /** Which path granted this — controls the idempotency guard. */
  source: "checkout" | "webhook";
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
};

export type GrantPlanResult = {
  ok: true;
  plan: string;
  recordFailures: string[];
  /** True when the webhook found the plan already settled and did nothing. */
  skipped?: boolean;
};

/**
 * Grants (or, from the webhook, reconciles) a paid plan for a user's organization.
 *
 * Idempotency is by design rather than by a stored key: the webhook is a *fallback*, so it
 * only writes when the org is not already on a paid plan. That single check prevents every
 * problematic replay —
 *   - a Razorpay retry of the same delivery (the first grant sets `is_paid`, the retry skips);
 *   - a stale delivery for an older/lower order arriving after the user already paid for a
 *     higher plan (skipped, so the webhook can never *downgrade* a paying customer).
 * The synchronous checkout path is authoritative and always runs — it is the one the user is
 * waiting on, and it carries the accurate promotion attribution.
 */
export async function grantPlanUpgrade(input: GrantPlanInput): Promise<GrantPlanResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;

  const planUpper = input.plan.toUpperCase();
  const billingPeriod = input.billing;
  const finalPrice = input.finalPrice;
  const originalPrice = input.originalPrice ?? finalPrice;

  // Resolve the org via admin (the webhook has no user-scoped client).
  const { data: profile, error: pErr } = await admin
    .from("profiles")
    .select("email, current_organization_id")
    .eq("id", input.userId)
    .maybeSingle();
  if (pErr || !profile?.current_organization_id) {
    throw new Error(`No organization found for user ${input.userId}`);
  }
  const orgId = profile.current_organization_id as string;

  // Idempotency / safety guard for the fallback path.
  const { data: org } = await admin
    .from("organizations")
    .select("plan, settings")
    .eq("id", orgId)
    .maybeSingle();
  const alreadyPaid = org?.settings?.is_paid === true;
  if (input.source === "webhook" && alreadyPaid) {
    // Already settled by the synchronous checkout (or an earlier webhook delivery).
    // Do not re-write ledger/history rows, and never downgrade a paying org.
    if (org?.plan !== planUpper) {
      console.warn(
        `[subscriptions] webhook for ${planUpper} on org ${orgId} skipped: org is already on paid plan ${org?.plan}. ` +
          `If this was a genuine upgrade the synchronous checkout should have applied it; verify order ${input.razorpayOrderId}.`,
      );
    }
    return { ok: true, plan: org?.plan ?? planUpper, recordFailures: [], skipped: true };
  }

  const recordFailures: string[] = [];
  const record = async (label: string, op: PromiseLike<{ error: unknown }>) => {
    const { error } = await op;
    if (error) {
      recordFailures.push(label);
      console.error(`[subscriptions] ${label} write failed:`, error);
    }
  };

  // 1. Organization: activate plan, clear the trial clock so it cannot re-lock.
  const { error: uErr } = await admin
    .from("organizations")
    .update({ plan: planUpper, trial_ends_at: null, settings: { is_paid: true } })
    .eq("id", orgId);
  if (uErr) {
    throw new Error(`Failed to update organization plan: ${uErr.message}`);
  }

  // The 30s subscription-state cache would otherwise keep the workspace locked after payment.
  const { invalidateSubscriptionState } = await import("./subscription.server");
  invalidateSubscriptionState(input.userId);

  await record("studios.plan", admin.from("studios").update({ plan: planUpper }).eq("id", orgId));

  // 2. Active subscription record.
  const { data: existingSub } = await admin
    .from("subscriptions")
    .select("id")
    .eq("studio_id", orgId)
    .maybeSingle();

  const renewsAt = new Date(
    Date.now() + (billingPeriod === "yearly" ? 365 : 30) * 86400000,
  ).toISOString();
  const now = new Date().toISOString();

  const fullSubPayload = {
    studio_id: orgId,
    plan: planUpper,
    status: "Active",
    renews_at: renewsAt,
    updated_at: now,
    amount: finalPrice,
    original_price: originalPrice,
    discount: originalPrice - finalPrice,
    final_price: finalPrice,
    founder_status: input.founderStatus ?? null,
    subscription_date: now,
  };
  // Fallback for environments where the promotions migration hasn't been applied.
  const basicSubPayload = {
    studio_id: orgId,
    plan: planUpper,
    status: "Active",
    renews_at: renewsAt,
    updated_at: now,
    amount: finalPrice,
  };

  async function persistSub(payload: any) {
    if (existingSub) {
      return admin.from("subscriptions").update(payload).eq("id", existingSub.id);
    }
    return admin.from("subscriptions").insert(payload);
  }

  let subRes = await persistSub(fullSubPayload);
  if (subRes.error && /column .* does not exist|Could not find the/i.test(subRes.error.message)) {
    console.warn(
      "[subscriptions] promotion columns missing; falling back to basic payload:",
      subRes.error.message,
    );
    subRes = await persistSub(basicSubPayload);
  }
  if (subRes.error) {
    console.error("[subscriptions] insert/update failed:", subRes.error);
    throw new Error(`Failed to persist subscription: ${subRes.error.message}`);
  }

  // 3. Sync selected_plan in invitation_accounts.
  await record(
    "invitation_accounts.selected_plan",
    admin
      .from("invitation_accounts")
      .update({
        selected_plan: planUpper === "CREATOR" ? "STANDARD" : "PREMIUM",
        updated_at: now,
      })
      .eq("user_id", input.userId),
  );

  // 4. Subscription history.
  await record(
    "subscription_history",
    admin.from("subscription_history").insert({
      studio_id: orgId,
      user_id: input.userId,
      new_plan: planUpper,
      action: "upgrade",
      reason: input.reason,
      performed_by: input.userId,
    }),
  );

  // 5. Billing ledger.
  await record(
    "billing_ledgers",
    admin.from("billing_ledgers").insert({
      user_id: input.userId,
      studio_id: orgId,
      amount: finalPrice,
      type: "debit",
      description: `Plan Upgrade Checkout: ${planUpper} Tier`,
    }),
  );

  // 6. Audit event.
  await record(
    "audit_events",
    admin.from("audit_events").insert({
      user_id: input.userId,
      event_type: "subscription_upgrade",
      details: {
        new_plan: planUpper,
        reason: input.reason,
        performed_by: input.userId,
        source: input.source,
        razorpay_order_id: input.razorpayOrderId ?? null,
        razorpay_payment_id: input.razorpayPaymentId ?? null,
      },
    }),
  );

  if (recordFailures.length) {
    // The plan is live and the money is taken — do not fail. But these are the rows
    // finance reconciles against, so make the gap loud.
    console.error(
      `[subscriptions] plan ${planUpper} activated for org ${orgId} (source=${input.source}) with missing records:`,
      recordFailures.join(", "),
    );
  }

  return { ok: true, plan: planUpper, recordFailures };
}
