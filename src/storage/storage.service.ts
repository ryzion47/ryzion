/**
 * Storage service — the single entry point business logic imports.
 *
 * Selects a concrete StorageProvider based on env (`STORAGE_PROVIDER`).
 * All server functions must go through `getStorageProvider()`; direct
 * imports of a concrete provider are forbidden by convention (grep the
 * repo — every hit that is not this file or a *.provider.ts is a bug).
 */

import type { StorageProvider } from "./provider";

let cached: StorageProvider | null = null;

export async function getStorageProvider(): Promise<StorageProvider> {
  if (cached) return cached;
  const provider = (process.env.STORAGE_PROVIDER ?? "b2").toLowerCase();
  if (provider !== "b2") {
    throw new Error(
      `Unsupported STORAGE_PROVIDER: ${provider}. ` +
        `Only "b2" is wired for production storage. ` +
        `Configure Backblaze credentials or add a new *.provider.ts.`,
    );
  }
  const { BackblazeStorageProvider } = await import("./backblaze.provider");
  cached = new BackblazeStorageProvider();
  return cached;
}

/** For unit tests / provider swap-in. Not for runtime feature code. */
export function __setStorageProvider(p: StorageProvider | null) {
  cached = p;
}
