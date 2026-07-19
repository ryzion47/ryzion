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

// Validate Supabase environment variables on startup.
// We check window presence so this only logs on the client side, avoiding double execution.
if (typeof window !== "undefined") {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (supabaseUrl) {
    console.log("✓ Supabase URL loaded");
  } else {
    console.error(
      "✗ Supabase URL is missing (VITE_SUPABASE_URL is not set). Please check your environment variables.",
    );
  }

  if (supabaseAnonKey) {
    console.log("✓ Supabase key loaded");
  } else {
    console.error(
      "✗ Supabase key is missing (VITE_SUPABASE_ANON_KEY is not set). Please check your environment variables.",
    );
  }
}
