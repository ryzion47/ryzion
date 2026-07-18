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
        const { seedSuperAdminFromEnv } = await import("@/lib/admin-seed.server");
        const result = await seedSuperAdminFromEnv();
        return Response.json(result);
      },
    },
  },
});
