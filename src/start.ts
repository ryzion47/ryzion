import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { initObservability } from "@/lib/observability/adapters.server";
import { log, newId } from "@/lib/observability/logger.server";

initObservability();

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

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [observabilityMiddleware, errorMiddleware],
}));
