/**
 * Razorpay plan checkout, in one place.
 *
 * This was duplicated twice inside settings.tsx (once per plan card) and needed a third
 * copy for the trial-expired paywall in shell.tsx. A locked workspace replaces the whole
 * shell, so it cannot send the user to Settings to pay -- it has to host checkout itself,
 * which is the reason this got extracted rather than copied again.
 *
 * Deliberately framework-agnostic: the caller passes in the already-bound server functions
 * (they come from `useServerFn`, which only works inside a component) and its own callbacks.
 */

export type PlanCode = "CREATOR" | "STUDIO";
export type BillingPeriod = "monthly" | "yearly";

type CreateOrderFn = (args: { data: { plan: string; billing: BillingPeriod } }) => Promise<{
  razorpayOrderId: string;
  amount: number;
  razorpayKeyId: string;
}>;

type VerifyPaymentFn = (args: {
  data: {
    plan: string;
    billing: BillingPeriod;
    orderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  };
}) => Promise<unknown>;

/** Loads Razorpay's checkout script once and resolves whether it is usable. */
export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const PLAN_LABEL: Record<PlanCode, string> = {
  CREATOR: "Creator",
  STUDIO: "Studio",
};

/**
 * Opens Razorpay for a plan upgrade and settles it server-side.
 *
 * `onFinally` fires on every exit path including the user dismissing the modal. The
 * original inline version had no `ondismiss` handler, so closing checkout left the caller's
 * "updating" state stuck on and the button disabled until a page reload.
 */
export async function startPlanCheckout(args: {
  plan: PlanCode;
  billing: BillingPeriod;
  createOrder: CreateOrderFn;
  verifyPayment: VerifyPaymentFn;
  prefill?: { name?: string; email?: string; contact?: string };
  onSuccess: (plan: PlanCode) => void;
  onError: (message: string) => void;
  onFinally?: () => void;
}): Promise<void> {
  const { plan, billing, createOrder, verifyPayment, prefill, onSuccess, onError, onFinally } =
    args;
  const label = PLAN_LABEL[plan];
  const period = billing === "yearly" ? "Yearly" : "Monthly";

  try {
    if (!(await loadRazorpayScript())) {
      throw new Error("Failed to load Razorpay checkout script.");
    }

    const order = await createOrder({ data: { plan, billing } });

    const options = {
      key: order.razorpayKeyId,
      amount: Math.round(order.amount * 100),
      currency: "INR",
      name: "Ryzion OS",
      description: `Upgrade Workspace Plan to ${label} (${period})`,
      order_id: order.razorpayOrderId,
      handler: async (response: { razorpay_payment_id?: string; razorpay_signature?: string }) => {
        try {
          if (!response.razorpay_payment_id || !response.razorpay_signature) {
            throw new Error("Razorpay did not return a valid payment id / signature.");
          }
          // updateSubscriptionPlan re-fetches this order from Razorpay and checks that its
          // amount, notes and paid status match the claim before granting anything --
          // the signature alone proves the payment is real, not what it bought.
          await verifyPayment({
            data: {
              plan,
              billing,
              orderId: order.razorpayOrderId,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            },
          });
          onSuccess(plan);
        } catch (err) {
          onError(
            `Payment went through but the upgrade could not be recorded: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        } finally {
          onFinally?.();
        }
      },
      prefill: {
        name: prefill?.name || "",
        email: prefill?.email || "",
        contact: prefill?.contact || "",
      },
      theme: { color: "#4A5BE0" },
      modal: {
        // Without this the caller's pending state never clears when checkout is closed.
        ondismiss: () => onFinally?.(),
      },
    };

    const Razorpay = (window as unknown as { Razorpay: new (o: unknown) => { open: () => void } })
      .Razorpay;
    new Razorpay(options).open();
  } catch (err) {
    onError(err instanceof Error ? err.message : String(err));
    onFinally?.();
  }
}

type CreateStorageOrderFn = (args: { data: { pack: string } }) => Promise<{
  razorpayOrderId: string;
  amount: number;
  sizeGb: number;
  billing: BillingPeriod;
  razorpayKeyId: string;
}>;

type ConfirmStorageFn = (args: {
  data: {
    pack: string;
    orderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    renew?: boolean;
  };
}) => Promise<{ addedGb: number; totalGb: number; expiresAt?: string; renewed?: boolean }>;

/**
 * Opens Razorpay for a storage add-on and settles it server-side.
 *
 * Same shape as startPlanCheckout, including the `ondismiss` handler that clears the
 * caller's pending state when the modal is closed. What differs is what the server does
 * with it: confirmStorageAddonPurchase grants GB rather than a plan, and reports back the
 * studio's new total so the caller can show it without another round trip.
 */
export async function startStorageCheckout(args: {
  pack: string;
  /** Extend the current add-on's cycle instead of adding more GB on top. */
  renew?: boolean;
  createOrder: CreateStorageOrderFn;
  confirmPurchase: ConfirmStorageFn;
  prefill?: { name?: string; email?: string; contact?: string };
  onSuccess: (result: { addedGb: number; totalGb: number; renewed?: boolean }) => void;
  onError: (message: string) => void;
  onFinally?: () => void;
}): Promise<void> {
  const { pack, renew, createOrder, confirmPurchase, prefill, onSuccess, onError, onFinally } =
    args;

  try {
    if (!(await loadRazorpayScript())) {
      throw new Error("Failed to load Razorpay checkout script.");
    }

    const order = await createOrder({ data: { pack } });
    const period = order.billing === "yearly" ? "Yearly" : "Monthly";

    const options = {
      key: order.razorpayKeyId,
      amount: Math.round(order.amount * 100),
      currency: "INR",
      name: "Ryzion OS",
      description: `Storage add-on: ${order.sizeGb} GB (${period})`,
      order_id: order.razorpayOrderId,
      handler: async (response: { razorpay_payment_id?: string; razorpay_signature?: string }) => {
        try {
          if (!response.razorpay_payment_id || !response.razorpay_signature) {
            throw new Error("Razorpay did not return a valid payment id / signature.");
          }
          const result = await confirmPurchase({
            data: {
              pack,
              orderId: order.razorpayOrderId,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
              renew: renew === true,
            },
          });
          onSuccess(result);
        } catch (err) {
          onError(
            `Payment went through but the storage could not be added: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        } finally {
          onFinally?.();
        }
      },
      prefill: {
        name: prefill?.name || "",
        email: prefill?.email || "",
        contact: prefill?.contact || "",
      },
      theme: { color: "#4A5BE0" },
      modal: {
        ondismiss: () => onFinally?.(),
      },
    };

    const Razorpay = (window as unknown as { Razorpay: new (o: unknown) => { open: () => void } })
      .Razorpay;
    new Razorpay(options).open();
  } catch (err) {
    onError(err instanceof Error ? err.message : String(err));
    onFinally?.();
  }
}
