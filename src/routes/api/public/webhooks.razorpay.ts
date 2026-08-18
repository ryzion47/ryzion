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
            if (razorpayOrderId) {
              const { data: invOrder } = await (supabaseAdmin as any)
                .from("invitation_orders")
                .select("id, invitation_account_id, plan")
                .eq("razorpay_order_id", razorpayOrderId)
                .maybeSingle();

              if (invOrder) {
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

            // B. Log audit event
            await (supabaseAdmin as any).from("audit_events").insert({
              event_type: "payment_succeeded",
              details: {
                event,
                razorpay_order_id: razorpayOrderId,
                razorpay_payment_id: razorpayPaymentId,
                amount: paymentEntity?.amount ? paymentEntity.amount / 100 : 0,
              },
            });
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
