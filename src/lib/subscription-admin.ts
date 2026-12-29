/**
 * What a superadmin subscription action does to an organization's paid flag and trial clock.
 *
 * Pure so it can be tested without a database. The server gate
 * (assertSubscriptionActive) locks an org whose trial_ends_at has passed unless
 * settings.is_paid is true, so every action has to leave those two fields
 * agreeing with what the superadmin meant. The old code set is_paid but never
 * touched trial_ends_at: a studio moved from trial to a paid plan kept its trial
 * date and was locked out of its data the day that date passed (Dec 2026).
 */

export type AdminSubscriptionAction =
  | "upgrade"
  | "downgrade"
  | "pause"
  | "resume"
  | "cancel"
  | "renew"
  | "expire"
  | "extend"
  | "grant_trial";

export type OrgBillingState = {
  isPaid: boolean;
  trialEndsAt: string | null;
};

export type OrgBillingUpdate = {
  isPaid: boolean;
  /** undefined = leave trial_ends_at as it is. */
  trialEndsAt?: string | null;
};

const DAY_MS = 86_400_000;

export function orgBillingUpdateFor(
  action: AdminSubscriptionAction,
  current: OrgBillingState,
  opts: { extendDays?: number; trialDays: number; now?: number },
): OrgBillingUpdate {
  const now = opts.now ?? Date.now();

  switch (action) {
    case "expire":
    case "cancel":
      // Unpaid; the trial clock is left alone (an org with no trial date is not locked by it).
      return { isPaid: false };

    case "grant_trial":
      // A fresh trial from today, not a paid plan.
      return { isPaid: false, trialEndsAt: new Date(now + opts.trialDays * DAY_MS).toISOString() };

    case "extend": {
      // An org still on its trial gets more trial days; it does not become paid by accident.
      if (!current.isPaid && current.trialEndsAt) {
        const from = Math.max(now, new Date(current.trialEndsAt).getTime());
        const days = opts.extendDays && opts.extendDays > 0 ? opts.extendDays : 0;
        return { isPaid: false, trialEndsAt: new Date(from + days * DAY_MS).toISOString() };
      }
      return { isPaid: true, trialEndsAt: null };
    }

    default:
      // upgrade / downgrade / renew / resume / pause: a paid plan, with the trial clock cleared
      // so it can never re-lock the workspace.
      return { isPaid: true, trialEndsAt: null };
  }
}
