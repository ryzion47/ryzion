// Runtime environment helper.
// Set VITE_APP_ENV in .env per project: "development" | "staging" | "production".
// Defaults to "development" when unset so local work is never mistaken for prod.

export type AppEnv = "development" | "staging" | "production";

export function getAppEnv(): AppEnv {
  const raw =
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_APP_ENV) ||
    (typeof process !== "undefined" && process.env?.VITE_APP_ENV) ||
    "development";
  const v = String(raw).toLowerCase();
  if (v === "production" || v === "prod" || v === "live") return "production";
  if (v === "staging" || v === "stage" || v === "test" || v === "qa") return "staging";
  return "development";
}

export const isProduction = () => getAppEnv() === "production";
export const isStaging = () => getAppEnv() === "staging";
export const isDevelopment = () => getAppEnv() === "development";
