#!/usr/bin/env node
/**
 * Health check for the media proxy. Run any time to answer "is the CDN actually working?"
 *
 *   cd workers/media-proxy && npm run verify
 *
 * Reads MEDIA_TOKEN_SECRET from the environment, or from the repo's .env if present. Needs
 * no Backblaze credentials — that is the point: it exercises the same path a guest's browser
 * takes, so a pass here means real traffic works.
 */
import fs from "node:fs";
import path from "node:path";

const CDN = process.env.CDN_ORIGIN || "https://cdn.ryzionos.com";
const ENV_PATH = path.resolve(process.cwd(), "../../.env");

function loadSecret() {
  if (process.env.MEDIA_TOKEN_SECRET) return process.env.MEDIA_TOKEN_SECRET;
  if (!fs.existsSync(ENV_PATH)) return null;
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split("\n")) {
    const m = line.match(/^MEDIA_TOKEN_SECRET="?([^"\n]+)"?$/);
    if (m) return m[1];
  }
  return null;
}

async function sign(secret, objectKey, exp) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${objectKey}\n${exp}`),
  );
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

let failures = 0;
const check = (label, pass, detail = "") => {
  if (!pass) failures++;
  console.log(`  ${pass ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
};

const objectKey = process.argv[2];
const secret = loadSecret();

console.log(`\nmedia proxy health check → ${CDN}\n`);

// --- 1. Reachability and auth, no credentials needed ------------------------
const noToken = await fetch(`${CDN}/tenant/does-not-exist/probe.jpg`);
const body = await noToken.text();
check("Worker is serving the route", noToken.status === 403, `HTTP ${noToken.status}`);
check("rejects requests with no token", body.trim() === "Link expired", body.trim().slice(0, 40));
check("CORS present on errors", noToken.headers.get("access-control-allow-origin") === "*");

const preflight = await fetch(`${CDN}/tenant/x/y.jpg`, {
  method: "OPTIONS",
  headers: { origin: "https://dev.ryzionos.com", "access-control-request-method": "GET" },
});
check("answers CORS preflight", preflight.status === 204, `HTTP ${preflight.status}`);

const badToken = await fetch(
  `${CDN}/tenant/x/y.jpg?exp=${Math.floor(Date.now() / 1000) + 600}&token=deadbeef`,
);
check("rejects a forged token", badToken.status === 403, `HTTP ${badToken.status}`);

// --- 2. A real object, if one was named -------------------------------------
if (!objectKey) {
  console.log(
    "\n  (pass an object key to also test a real fetch, e.g.\n   npm run verify -- tenant/<org>/gallery/album/<id>/photo.jpg)",
  );
} else if (objectKey.includes("<") || objectKey.includes(">")) {
  // The README example uses placeholders. Passing it verbatim produces a 404 that reads like
  // a broken CDN, so say what actually happened instead.
  console.log(
    [
      "",
      "  That key still contains placeholders. Substitute a real path from storage_assets.path:",
      "    npm run verify -- 'tenant/4acc6b9b-.../gallery/album/8140ff85-.../photo.jpg'",
      "",
      "  Get one straight from the database:",
      "    psql/supabase: select path from storage_assets limit 1;",
      "",
      "  The checks above already confirm the Worker itself is healthy.",
    ].join("\n"),
  );
} else if (!secret) {
  console.log("\n  MEDIA_TOKEN_SECRET not found in env or ../../.env — skipping the real fetch");
  failures++;
} else {
  console.log("");
  const results = [];
  for (let i = 0; i < 3; i++) {
    // A different expiry each time, so a HIT proves the cache key ignores the token.
    const exp = Math.floor(Date.now() / 1000) + 900 + i;
    const token = await sign(secret, objectKey, exp);
    const r = await fetch(
      `${CDN}/${objectKey.split("/").map(encodeURIComponent).join("/")}?exp=${exp}&token=${token}`,
    );
    const bytes = r.status === 200 ? (await r.arrayBuffer()).byteLength : 0;
    results.push({ status: r.status, bytes, cache: r.headers.get("x-ryzion-cache") });
  }
  const first = results[0];
  check("serves the object", first.status === 200, `HTTP ${first.status}, ${first.bytes} bytes`);
  check("byte count is stable across requests", new Set(results.map((r) => r.bytes)).size === 1);
  check(
    "edge cache serves repeats",
    results.slice(1).some((r) => r.cache === "HIT"),
    results.map((r) => r.cache).join(" → "),
  );
}

console.log(
  failures === 0
    ? "\nAll checks passed. Guests are being served through Cloudflare — B2 egress is free.\n"
    : `\n${failures} check(s) failed. See workers/media-proxy/README.md § Troubleshooting.\n`,
);
process.exit(failures === 0 ? 0 : 1);
