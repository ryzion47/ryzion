import { createFileRoute } from "@tanstack/react-router";
import { getAppEnv } from "@/lib/env";

/**
 * Public bootstrap endpoint for the FIRST-EVER super admin.
 * - Reads credentials from server env vars (DEV_SUPER_ADMIN_EMAIL / _PASSWORD).
 * - Refuses outside development environment.
 * - Idempotent.
 * POST /api/public/seed-dev-admin
 */
export const Route = createFileRoute("/api/public/seed-dev-admin")({
  server: {
    handlers: {
      POST: async () => {
        if (getAppEnv() !== "development") {
          return new Response(
            JSON.stringify({
              error: "Forbidden — bootstrap seeding is disabled outside development",
            }),
            {
              status: 403,
              headers: { "content-type": "application/json" },
            },
          );
        }
        const { seedSuperAdminFromEnv } = await import("@/lib/admin-seed.server");
        const result = await seedSuperAdminFromEnv();
        return Response.json(result);
      },
    },
  },
});
