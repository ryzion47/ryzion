import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { initObservability } from "@/lib/observability/adapters.server";
import { log, newId } from "@/lib/observability/logger.server";
import { generateNonce, runWithNonce, buildCsp } from "@/lib/csp.server";
import { friendlyValidationError } from "@/lib/friendly-validation";

initObservability();

/**
 * Strict Content-Security-Policy with a per-request nonce, replacing the old static
 * `script-src 'unsafe-inline'`. A fresh nonce is generated per request, made visible to
 * getRouter() (which stamps it on every inline script the router renders) via AsyncLocalStorage,
 * and named in the response header — so the two always match. Enforced only in built output;
 * the vite dev server injects its own un-nonced HMR scripts and is left alone. Placed first so it
 * wraps the entire render.
 */
const cspMiddleware = createMiddleware().server(async ({ next }) => {
  if (!import.meta.env.PROD) return next();

  const nonce = generateNonce();
  const result = await runWithNonce(nonce, () => next());
  const contentType = result.response.headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    result.response.headers.set("Content-Security-Policy", buildCsp(nonce));
  }
  return result;
});

const observabilityMiddleware = createMiddleware().server(async ({ next, request }) => {
  const request_id = request.headers.get("x-request-id") ?? newId("req");
  const correlation_id = request.headers.get("x-correlation-id") ?? request_id;
  const started = performance.now();
  const url = new URL(request.url);
  try {
    const res = await next();
    const dur = Math.round(performance.now() - started);
    log.info(
      "http.ok",
      { method: request.method, path: url.pathname, duration_ms: dur },
      { request_id, correlation_id, route: url.pathname, duration_ms: dur },
    );
    return res;
  } catch (err) {
    const dur = Math.round(performance.now() - started);
    log.error(
      "http.err",
      err,
      { method: request.method, path: url.pathname },
      { request_id, correlation_id, route: url.pathname, duration_ms: dur },
    );
    throw err;
  }
});

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    log.error("unhandled", error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

/**
 * A server function whose input fails validation used to send the raw Zod issue list back as the
 * error message, and forms printed that JSON to the user. Rethrow it as one readable sentence.
 */
const friendlyValidationMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    try {
      return await next();
    } catch (err) {
      throw friendlyValidationError(err) ?? err;
    }
  },
);

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth, friendlyValidationMiddleware],
  requestMiddleware: [cspMiddleware, observabilityMiddleware, errorMiddleware],
}));
