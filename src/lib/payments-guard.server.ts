// Server-only guard: refuses to use Razorpay LIVE keys unless VITE_APP_ENV === "production".
// Import this inside your Razorpay server-function handlers before creating the client.
//
// Usage:
//   import { assertPaymentEnv } from "@/lib/payments-guard.server";
//   const { keyId, keySecret } = assertPaymentEnv();
//   const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });

type PaymentEnv = "development" | "staging" | "production";

function readAppEnv(): PaymentEnv {
  const raw = String(
    process.env.VITE_APP_ENV ?? process.env.APP_ENV ?? "development",
  ).toLowerCase();
  if (raw === "production" || raw === "prod" || raw === "live") return "production";
  if (raw === "staging" || raw === "stage" || raw === "test" || raw === "qa") return "staging";
  return "development";
}

/**
 * Reads Razorpay keys and asserts test vs live keys match APP_ENV.
 * Razorpay test keys look like `rzp_test_...`; live keys look like `rzp_live_...`.
 */
export function assertPaymentEnv() {
  const env = readAppEnv();
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET as secrets for this environment.",
    );
  }

  const isLive = keyId.startsWith("rzp_live_");
  const isTest = keyId.startsWith("rzp_test_");

  if (isLive && env !== "production") {
    throw new Error(
      `Refusing to use Razorpay LIVE keys in "${env}". Only VITE_APP_ENV="production" may hold live keys.`,
    );
  }
  if (!isLive && !isTest) {
    throw new Error(
      "Razorpay key format not recognized. Expected `rzp_test_...` or `rzp_live_...`.",
    );
  }
  if (env === "production" && !isLive) {
    // Not fatal — you may deliberately run prod on test keys during a soft launch.
    // Log a loud warning so it's visible in server logs.
    console.warn("[payments-guard] Production is using Razorpay TEST keys.");
  }

  return { env, keyId, keySecret, mode: isLive ? "live" : ("test" as "live" | "test") };
}

/** The subset of Razorpay's order object this module reasons about. */
export type RazorpayOrder = {
  id?: string;
  amount?: number; // paise
  currency?: string;
  status?: string; // created | attempted | paid
  notes?: Record<string, string> | null;
};

export type ExpectedPurchase = {
  orderId: string;
  plan: string; // "creator" | "studio" | ...
  billing: string; // "monthly" | "yearly"
  userId: string;
  amountPaise: number;
};

export type ExpectedStorageAddon = {
  orderId: string;
  pack: string; // "100gb" | "250gb" | ...
  billing: string; // "monthly" | "yearly"
  userId: string;
  amountPaise: number;
};

/** Terse to the caller by design: the log carries detail, the client gets no oracle. */
function rejector(orderId: string, userId: string) {
  return (why: string): never => {
    console.error(`[payments] order ${orderId} rejected for user ${userId}: ${why}`);
    throw new Error("Payment could not be verified against the order on record.");
  };
}

/**
 * The checks that are the same whatever was bought: the order exists, it is the one
 * claimed, the money actually settled, and the amount is to the rupee what the server
 * expects. What the money BOUGHT is checked by the callers below, from server-authored
 * notes the browser cannot influence.
 */
function assertOrderSettled(
  order: RazorpayOrder | null | undefined,
  expected: { orderId: string; amountPaise: number },
  reject: (why: string) => never,
): void {
  if (!order || !order.id) reject("order not found at Razorpay");
  if (order!.id !== expected.orderId) {
    reject(`order id mismatch (razorpay=${order!.id})`);
  }

  // `paid` is set once the payment against the order is captured. `created` and
  // `attempted` both mean no money has settled.
  if (order!.status !== "paid") {
    reject(`order status is "${order!.status}", expected "paid"`);
  }

  if (order!.currency && order!.currency !== "INR") {
    reject(`currency is ${order!.currency}, expected INR`);
  }

  if (order!.amount !== expected.amountPaise) {
    reject(`amount ${order!.amount} paise != expected ${expected.amountPaise} paise`);
  }
}

/**
 * Verifies that the order Razorpay holds is the order the client claims to have paid.
 *
 * The `razorpay_signature` on its own is not enough. It is
 * HMAC(order_id|payment_id, key_secret), so it proves the payment is real and belongs
 * to that order -- and nothing whatsoever about *what was bought*. `plan` and `billing`
 * arrive from the browser, and the price is recomputed from them server-side, so
 * without this check a user could order CREATOR/monthly (Rs 998), pay it, then submit
 * the verify call claiming STUDIO/yearly. The signature still validates and they are
 * upgraded two tiers for a twentieth of the price.
 *
 * So the order is refetched from Razorpay and treated as the authority on three things:
 * that the money actually arrived (`status === "paid"`), how much of it arrived, and --
 * via notes written at creation time, which the browser cannot influence -- who was
 * buying what.
 *
 * Pure and synchronous so the decision table is unit-testable without touching the network.
 */
export function assertOrderMatchesPurchase(
  order: RazorpayOrder | null | undefined,
  expected: ExpectedPurchase,
): void {
  const reject = rejector(expected.orderId, expected.userId);

  assertOrderSettled(order, expected, reject);

  // Notes are set by createSubscriptionUpgradeOrder and are server-authored. An order
  // without them predates this check and cannot be trusted to describe its own purchase.
  const notes = order!.notes ?? {};
  if (!notes.plan || !notes.billing || !notes.user_id) {
    reject("order carries no server-authored notes; cannot confirm what was purchased");
  }
  if (notes.plan.toLowerCase() !== expected.plan.toLowerCase()) {
    reject(`plan mismatch (ordered=${notes.plan}, claimed=${expected.plan})`);
  }
  if (notes.billing.toLowerCase() !== expected.billing.toLowerCase()) {
    reject(`billing mismatch (ordered=${notes.billing}, claimed=${expected.billing})`);
  }
  // Stops one user from completing an order somebody else paid for.
  if (notes.user_id !== expected.userId) {
    reject(`order belongs to user ${notes.user_id}`);
  }
}

/**
 * The same contract for a storage add-on, which grants GB rather than a plan.
 *
 * Kept as its own function rather than a `type` field on the one above, because the
 * failure it guards against is specifically cross-purchase substitution: an order for
 * the ₹199 100 GB pack must not be redeemable as the ₹2,800 2 TB one, and a plan order
 * must not be redeemable for storage at all. `notes.type` is asserted for exactly that
 * reason — a plan order carries no `type`, so it can never satisfy this check.
 */
export function assertOrderMatchesStorageAddon(
  order: RazorpayOrder | null | undefined,
  expected: ExpectedStorageAddon,
): void {
  const reject = rejector(expected.orderId, expected.userId);

  assertOrderSettled(order, expected, reject);

  const notes = order!.notes ?? {};
  if (!notes.pack || !notes.billing || !notes.user_id) {
    reject("order carries no server-authored notes; cannot confirm what was purchased");
  }
  if (notes.type !== "storage_addon") {
    reject(`order type is "${notes.type ?? "(none)"}", expected "storage_addon"`);
  }
  if (notes.pack.toLowerCase() !== expected.pack.toLowerCase()) {
    reject(`pack mismatch (ordered=${notes.pack}, claimed=${expected.pack})`);
  }
  if (notes.billing.toLowerCase() !== expected.billing.toLowerCase()) {
    reject(`billing mismatch (ordered=${notes.billing}, claimed=${expected.billing})`);
  }
  if (notes.user_id !== expected.userId) {
    reject(`order belongs to user ${notes.user_id}`);
  }
}
