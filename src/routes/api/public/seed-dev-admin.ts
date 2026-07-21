import { createFileRoute } from "@tanstack/react-router";

/**
 * Public bootstrap endpoint for the FIRST-EVER super admin.
 * - Reads credentials from server env vars (DEV_SUPER_ADMIN_EMAIL / _PASSWORD).
 * - Refuses in production.
 * - Idempotent.
 * POST /api/public/seed-dev-admin
 */
export const Route = createFileRoute("/api/public/seed-dev-admin")({
  server: {
    handlers: {
      POST: async () => {
        const env = (
          process.env.VITE_APP_ENV ??
          process.env.APP_ENV ??
          "development"
        ).toLowerCase();
        if (env === "production" || env === "prod" || env === "live") {
          return new Response(
            JSON.stringify({ error: "Forbidden — bootstrap seeding is disabled in production" }),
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
