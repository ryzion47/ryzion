import { defineConfig } from "vitest/config";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tsConfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const isTest = typeof process !== "undefined" && !!process.env.VITEST;

// Vercel runs the server functions in one region (iad1 by default), and every
// server function makes several sequential Supabase round-trips. Each Supabase
// project lives in a different AWS region, so the function region has to
// follow the project the build points at — from iad1 to Tokyo (dev) each
// round-trip cost ~170 ms and a single server function took 1–2.5 s.
// VERCEL_FUNCTION_REGION overrides the mapping.
const FUNCTION_REGION_BY_SUPABASE_REF: Record<string, string> = {
  bdjulmenjmdsngmqnwnn: "hnd1", // dev — ap-northeast-1 (Tokyo)
  mdfpxvhwhrqbqnndyozw: "sin1", // test — ap-southeast-1 (Singapore)
  xypwpeplpbzhsniowszk: "bom1", // prod — ap-south-1 (Mumbai)
};

function vercelFunctionRegion(): string | undefined {
  if (process.env.VERCEL_FUNCTION_REGION) return process.env.VERCEL_FUNCTION_REGION;
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(url)?.[1];
  return ref ? FUNCTION_REGION_BY_SUPABASE_REF[ref] : undefined;
}

const functionRegion = vercelFunctionRegion();

export default defineConfig({
  plugins: [
    !isTest &&
      tanstackStart({
        server: { entry: "server" },
        importProtection: {
          behavior: "error",
          client: {
            files: ["**/server/**"],
            specifiers: ["server-only"],
          },
        },
      }),
    viteReact(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tailwindcss(),
    !isTest &&
      nitro({
        defaultPreset: process.env.VERCEL ? "vercel" : "cloudflare-module",
        ...(functionRegion ? { vercel: { functions: { regions: [functionRegion] } } } : {}),
      }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ].filter(Boolean) as any[],
  css: {
    transformer: "lightningcss",
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
    ],
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
  },
  test: {
    include: ["src/tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/node_modules_old/**"],
  },
});
