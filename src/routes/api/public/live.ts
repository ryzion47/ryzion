import { createFileRoute } from "@tanstack/react-router";

/** Liveness — the worker is running. No dependencies checked. */
export const Route = createFileRoute("/api/public/live")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ status: "ok", ts: new Date().toISOString() }), {
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        }),
    },
  },
});
