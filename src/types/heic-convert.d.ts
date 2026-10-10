// heic-convert ships no types. It decodes HEIC/HEIF (which Sharp's prebuilt libheif can't, for lack
// of an HEVC decoder plugin) to a JPEG/PNG ArrayBuffer via libheif-js/wasm-bundle — self-contained
// WASM, so it runs on Vercel's serverless runtime with no native dependency. Loaded defensively in
// derivatives.server.ts (CJS→ESM interop varies by bundler), so the shape is intentionally loose.
declare module "heic-convert";
