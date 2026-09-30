import { createFileRoute } from "@tanstack/react-router";
import crypto from "node:crypto";

/**
 * Razorpay Payment Gateway Webhook Receiver (Task C-4)
 * Handles payment verification, signature validation, and updates
 * invitation_orders, invitation_accounts, and subscriptions.
 */
export const Route = createFileRoute("/api/public/webhooks/razorpay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const rawBody = await request.text();
          const signature = request.headers.get("x-razorpay-signature");
          const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

          // 1. HMAC Signature Verification — fail closed
          if (!webhookSecret) {
            console.error("RAZORPAY_WEBHOOK_SECRET is not configured");
            return new Response(JSON.stringify({ error: "Webhook verification not configured" }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            });
          }

          if (!signature) {
            return new Response(JSON.stringify({ error: "Missing webhook signature" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          const expectedSignature = crypto
            .createHmac("sha256", webhookSecret)
            .update(rawBody)
            .digest("hex");

          // Constant-time comparison. A plain `!==` leaks, through timing, how many leading
          // bytes matched; timingSafeEqual does not. Guard the length first, since
          // timingSafeEqual throws on unequal-length buffers.
          const expectedBuf = Buffer.from(expectedSignature, "utf8");
          const providedBuf = Buffer.from(signature, "utf8");
          if (
            expectedBuf.length !== providedBuf.length ||
            !crypto.timingSafeEqual(expectedBuf, providedBuf)
          ) {
            return new Response(JSON.stringify({ error: "Invalid webhook signature" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          const payload = JSON.parse(rawBody);
          const event = payload.event;
          const paymentEntity = payload.payload?.payment?.entity;
          const orderEntity = payload.payload?.order?.entity;

          const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
          const razorpayPaymentId = paymentEntity?.id;

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          if (event === "order.paid" || event === "payment.captured") {
            // A. Update invitation orders
            let handledInvitation = false;
            if (razorpayOrderId) {
              const { data: invOrder } = await (supabaseAdmin as any)
                .from("invitation_orders")
                .select("id, invitation_account_id, plan")
                .eq("razorpay_order_id", razorpayOrderId)
                .maybeSingle();

              if (invOrder) {
                handledInvitation = true;
                await (supabaseAdmin as any)
                  .from("invitation_orders")
                  .update({
                    payment_status: "paid",
                    paid_at: new Date().toISOString(),
                    razorpay_payment_id: razorpayPaymentId,
                  })
                  .eq("id", invOrder.id);

                await (supabaseAdmin as any)
                  .from("invitation_accounts")
                  .update({
                    payment_status: "paid",
                    selected_plan: invOrder.plan,
                    status: "published",
                    slug_status: "published",
                    published_at: new Date().toISOString(),
                  })
                  .eq("id", invOrder.invitation_account_id);
              }
            }

            // A2. Plan subscription reconciliation.
            //
            // The synchronous checkout (updateSubscriptionPlan) is the primary path and runs
            // while the browser waits. This is the fallback for when it never completes — the
            // user closed the tab or lost connection after Razorpay captured the money. Without
            // it, a paid customer could be left locked out of the workspace they paid for.
            //
            // The order is refetched from Razorpay so its server-authored `notes` (written at
            // creation time, which the browser cannot influence) are the authority on who bought
            // what. grantPlanUpgrade is idempotent for this path: it no-ops when the org is
            // already on a paid plan, so a retry — or a delivery that races the synchronous
            // path — cannot double-charge the ledger or downgrade a paying org. Errors are left
            // to propagate to the outer handler (HTTP 500) so Razorpay retries a transient
            // failure rather than silently dropping the payment.
            if (razorpayOrderId && !handledInvitation) {
              const { assertPaymentEnv } = await import("@/lib/payments-guard.server");
              const { keyId, keySecret } = assertPaymentEnv();
              const rzpAuth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
              const orderRes = await fetch(
                `https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`,
                { headers: { Authorization: `Basic ${rzpAuth}` } },
              );
              if (orderRes.ok) {
                const order = await orderRes.json();
                const notes = (order?.notes ?? {}) as Record<string, string>;
                const isStorageAddon = notes.type === "storage_addon";
                const isPlanOrder = !!notes.plan && !!notes.user_id && !notes.type;

                if (order?.status === "paid" && isPlanOrder) {
                  const { grantPlanUpgrade } = await import("@/lib/subscription-grant.server");
                  const result = await grantPlanUpgrade({
                    userId: String(notes.user_id),
                    plan: String(notes.plan),
                    billing:
                      String(notes.billing).toLowerCase() === "yearly" ? "yearly" : "monthly",
                    finalPrice: typeof order.amount === "number" ? order.amount / 100 : 0,
                    reason: "Razorpay webhook reconciliation",
                    source: "webhook",
                    razorpayOrderId,
                    razorpayPaymentId,
                  });
                  console.log(
                    result.skipped
                      ? `[razorpay-webhook] plan order ${razorpayOrderId} already settled; no-op`
                      : `[razorpay-webhook] reconciled plan ${result.plan} for user ${notes.user_id} from order ${razorpayOrderId}`,
                  );
                } else if (isStorageAddon) {
                  // Storage add-ons settle synchronously (confirmStorageAddonPurchase). No
                  // webhook fallback yet — make it visible if one ever slips through.
                  console.warn(
                    `[razorpay-webhook] storage add-on order ${razorpayOrderId} has no webhook fallback; relies on the synchronous confirm path.`,
                  );
                }
              } else {
                console.error(
                  `[razorpay-webhook] could not fetch order ${razorpayOrderId} for reconciliation:`,
                  orderRes.status,
                );
              }
            }

            // B. Log audit event — idempotent on payment id so a Razorpay retry does not
            // duplicate the row finance reconciles against.
            let alreadyAudited = false;
            if (razorpayPaymentId) {
              const { data: existingAudit } = await (supabaseAdmin as any)
                .from("audit_events")
                .select("id")
                .eq("event_type", "payment_succeeded")
                .eq("details->>razorpay_payment_id", razorpayPaymentId)
                .maybeSingle();
              alreadyAudited = !!existingAudit;
            }
            if (!alreadyAudited) {
              await (supabaseAdmin as any).from("audit_events").insert({
                event_type: "payment_succeeded",
                details: {
                  event,
                  razorpay_order_id: razorpayOrderId,
                  razorpay_payment_id: razorpayPaymentId,
                  amount: paymentEntity?.amount ? paymentEntity.amount / 100 : 0,
                },
              });
            }
          } else if (event === "payment.failed") {
            if (razorpayOrderId) {
              await (supabaseAdmin as any)
                .from("invitation_orders")
                .update({ payment_status: "failed" })
                .eq("razorpay_order_id", razorpayOrderId);
            }

            await (supabaseAdmin as any).from("audit_events").insert({
              event_type: "payment_failed",
              details: {
                event,
                razorpay_order_id: razorpayOrderId,
                reason: paymentEntity?.error_description,
              },
            });
          }

          return new Response(JSON.stringify({ status: "success", event }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          console.error("Razorpay Webhook Error:", err);
          return new Response(
            JSON.stringify({ error: err?.message || "Webhook handling failed" }),
            {
              status: 500,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      },
    },
  },
});
