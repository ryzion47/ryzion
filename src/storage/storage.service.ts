/**
 * Storage service — the single entry point business logic imports.
 *
 * Selects a concrete StorageProvider based on env (`STORAGE_PROVIDER`).
 * Defaults to "supabase" in local dev if Backblaze keys are not provided.
 */

import type { StorageProvider } from "./provider";

let cached: StorageProvider | null = null;

export async function getStorageProvider(): Promise<StorageProvider> {
  if (cached) return cached;
  const provider = (process.env.STORAGE_PROVIDER ?? "supabase").toLowerCase();

  if (provider === "b2") {
    // Check if Backblaze credentials are configured
    const hasKeys =
      !!process.env.BACKBLAZE_KEY_ID &&
      !!process.env.BACKBLAZE_APPLICATION_KEY &&
      !!process.env.BACKBLAZE_BUCKET;

    if (hasKeys) {
      const { BackblazeStorageProvider } = await import("./backblaze.provider");
      cached = new BackblazeStorageProvider();
      return cached;
    }
    console.warn(
      "[storage] STORAGE_PROVIDER is 'b2' but Backblaze credentials are missing. Falling back to Supabase Storage for local dev.",
    );
  }

  const { SupabaseStorageProvider } = await import("./supabase.provider");
  cached = new SupabaseStorageProvider();
  return cached;
}

/** For unit tests / provider swap-in. Not for runtime feature code. */
export function __setStorageProvider(p: StorageProvider | null) {
  cached = p;
}
