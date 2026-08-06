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
