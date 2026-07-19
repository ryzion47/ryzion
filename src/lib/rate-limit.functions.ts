/**
 * Public server functions for pre-flight rate-limit checks.
 *
 * Login / signup / forgot / reset all run in the browser via the Supabase
 * JS client — we can't intercept those network calls. So the browser calls
 * `preflightAuthRateLimit` FIRST; if it returns { allowed: false }, we show
 * the friendly 429 message and never reach Supabase Auth.
 *
 * IP+email keyed (so a single bad actor from one IP can't lock out others,
 * and a single email can't be spammed from many IPs beyond its per-email cap).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  enforce,
  logSecurityEvent,
  clientIpFromRequest,
  normalizeEmail,
  type BucketName,
} from "./rate-limit.server";

const AuthPreflightInput = z.object({
  action: z.enum(["login", "signup", "forgot", "reset"]),
  email: z.string().email().optional(),
});

export type AuthPreflightResult = {
  allowed: boolean;
  retryAfter: number;
  resetAt: string;
  message?: string;
};

export const preflightAuthRateLimit = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => AuthPreflightInput.parse(raw))
  .handler(async ({ data }): Promise<AuthPreflightResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);
    const email = normalizeEmail(data.email);
    const bucket = data.action as BucketName;

    // Two dimensions: (a) hammering from one IP, (b) hammering one email.
    const ipHit = await enforce(bucket, `ip:${ip}`);
    const emailHit = email ? await enforce(bucket, `email:${email}`) : null;

    const blocked = !ipHit.allowed || (emailHit && !emailHit.allowed);
    if (blocked) {
      const worst =
        emailHit && !emailHit.allowed && emailHit.retryAfter > ipHit.retryAfter ? emailHit : ipHit;
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        ip,
        email: email || null,
        bucket,
        route: `auth/${data.action}`,
        detail: {
          retry_after: worst.retryAfter,
          scope: !ipHit.allowed ? "ip" : "email",
        },
      });
      return {
        allowed: false,
        retryAfter: worst.retryAfter,
        resetAt: worst.resetAt,
        message: friendly(data.action, worst.retryAfter),
      };
    }
    return { allowed: true, retryAfter: 0, resetAt: ipHit.resetAt };
  });

function friendly(action: string, seconds: number) {
  const t = seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds}s`;
  switch (action) {
    case "login":
      return `Too many sign-in attempts. Try again in ${t}.`;
    case "signup":
      return `Too many signup attempts. Try again in ${t}.`;
    case "forgot":
      return `Too many password reset requests. Try again in ${t}.`;
    case "reset":
      return `Too many reset attempts. Try again in ${t}.`;
    default:
      return `Too many requests. Try again in ${t}.`;
  }
}

/**
 * Public form submissions (guest RSVPs, contact forms, etc.).
 * Key: IP. Callers must pass a stable `formId` so different forms have
 * independent budgets.
 */
export const preflightPublicForm = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => z.object({ formId: z.string().min(1).max(64) }).parse(raw))
  .handler(async ({ data }): Promise<AuthPreflightResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);
    const hit = await enforce("public_form", `${data.formId}:ip:${ip}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        ip,
        bucket: "public_form",
        route: `form/${data.formId}`,
        detail: { retry_after: hit.retryAfter },
      });
      return {
        allowed: false,
        retryAfter: hit.retryAfter,
        resetAt: hit.resetAt,
        message: `Too many submissions. Try again in ${hit.retryAfter}s.`,
      };
    }
    return { allowed: true, retryAfter: 0, resetAt: hit.resetAt };
  });
