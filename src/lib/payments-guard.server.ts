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
