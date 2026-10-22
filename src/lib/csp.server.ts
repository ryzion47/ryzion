/**
 * Per-request CSP nonce, server-only.
 *
 * The app's Content-Security-Policy used to allow `script-src 'unsafe-inline'`, which turns any
 * HTML injection into script execution. To drop it we need a fresh nonce per request that is
 * both (a) stamped onto every inline script the framework renders and (b) named in the CSP
 * header for that same response. TanStack Router applies `router.options.ssr.nonce` to all of
 * its injected scripts/styles; we generate the value here, hand it to the router via an
 * AsyncLocalStorage the request middleware sets, and build the matching header from the same value.
 *
 * AsyncLocalStorage (not a module global) because a Worker isolate can interleave concurrent
 * requests — a shared global would leak one request's nonce into another's header.
 *
 * This module imports `node:async_hooks` and must never run its node code in the browser. In a
 * production build the `import.meta.env.SSR` guard in getRouter() lets Rollup dead-code-eliminate
 * it from the client bundle. Dev has no tree-shaking, so getRouter()'s static import DOES load this
 * module on the client — where `node:async_hooks` is Vite's browser stub that throws on property
 * access. So we access `AsyncLocalStorage` lazily, inside the server-only functions below, and
 * merely loading the module on the client stays inert. (Previously a top-level
 * `new AsyncLocalStorage()` threw at load and took hydration down — a blank page in dev.)
 */
import * as asyncHooks from "node:async_hooks";

// Constructed lazily and only ever reached on the server: runWithNonce / getRequestNonce are the
// only callers, and getRouter calls getRequestNonce exclusively under `import.meta.env.SSR`.
let nonceStore: import("node:async_hooks").AsyncLocalStorage<string> | undefined;
function store(): import("node:async_hooks").AsyncLocalStorage<string> {
  if (!nonceStore) nonceStore = new asyncHooks.AsyncLocalStorage<string>();
  return nonceStore;
}

/** Run `fn` (the SSR render) with `nonce` visible to getRouter via {@link getRequestNonce}. */
export function runWithNonce<T>(nonce: string, fn: () => T): T {
  return store().run(nonce, fn);
}

/** The nonce for the in-flight request, or undefined outside a request scope. */
export function getRequestNonce(): string | undefined {
  return store().getStore();
}

/** A fresh base64 nonce. 16 random bytes is the CSP-recommended minimum entropy. */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * The full Content-Security-Policy for a document response. Mirrors the policy that used to live
 * as a static header in vercel.json, with one change: `script-src` no longer carries
 * `'unsafe-inline'` — inline scripts are trusted only via the per-request nonce. Delivered as a
 * runtime header so it works identically whether the app is served from Vercel or the Worker,
 * and so the nonce can differ per request.
 */
export function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' permits WebAssembly compilation only (NOT arbitrary eval/new Function) —
    // needed for the client-side HEIC→JPEG decoder (libheif-js WASM) in the uploader. This is the
    // narrow, modern directive; we deliberately do not add 'unsafe-eval'.
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' blob: https://*.supabase.co https://*.razorpay.com https://static.cloudflareinsights.com https://www.googletagmanager.com https://accounts.google.com/gsi/client`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
    "img-src 'self' data: blob: https://*.supabase.co https://*.backblazeb2.com https://cdn.ryzionos.com https://cdn-dev.ryzionos.com https://*.unsplash.com",
    // Invitation background videos and music. Without this, media fell back to default-src 'self',
    // so a song or video uploaded in the builder (served from our storage via the CDN) was blocked.
    "media-src 'self' blob: https://*.backblazeb2.com https://cdn.ryzionos.com https://cdn-dev.ryzionos.com",
    "font-src 'self' https://fonts.gstatic.com",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.razorpay.com https://*.backblazeb2.com https://cdn.ryzionos.com https://cdn-dev.ryzionos.com https://openrouter.ai https://static.cloudflareinsights.com https://www.google-analytics.com https://accounts.google.com/gsi/",
    // Invitation sites embed a Google Map (MAP section) and YouTube/Vimeo films (VIDEOS section).
    // Without these the iframes were blocked on every published invitation. maps.google.com
    // redirects to www.google.com/maps/embed, hence the path-scoped second entry.
    "frame-src 'self' https://*.razorpay.com https://accounts.google.com/gsi/ https://maps.google.com https://www.google.com/maps/ https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}
