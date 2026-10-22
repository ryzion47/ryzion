// One-time move of photos/videos/songs embedded in invitation websites into storage.
//
// Before 22 Oct 2026 the builder saved uploads inside the website document as base64 `data:` URLs.
// Those sites are slow for guests and the builder (every autosave re-sends the photos), and one
// more photo pushes them past Vercel's 4.5 MB request limit. New uploads go to storage
// (src/components/ryzion-app/builder/upload-asset.ts); this script does the same for what is
// already embedded: each data: URL is uploaded to Backblaze (large photos shrunk to 2560 px) and
// replaced with the permanent /api/public/invitation-media/<key> link.
//
// Usage (repo root, with the TARGET environment's variables loaded):
//   set -a && source .env && set +a && node scripts/backfill-invitation-media.mjs           # preview
//   set -a && source .env && set +a && node scripts/backfill-invitation-media.mjs --apply   # write
//   add --only=<invitation account id> to limit it to one site
//
// Required env: SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, STORAGE_PROVIDER=b2,
//               BACKBLAZE_ENDPOINT, BACKBLAZE_BUCKET, BACKBLAZE_REGION, BACKBLAZE_KEY_ID,
//               BACKBLAZE_APPLICATION_KEY.
// Safe to re-run: documents without data: URLs are skipped. A document saved by its owner while
// the script ran is left alone (the write only applies if updated_at is unchanged) — re-run it.

import { randomBytes, createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
import sharp from "sharp";

const APPLY = process.argv.includes("--apply");
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
const env = process.env;
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const required = {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  BACKBLAZE_ENDPOINT: env.BACKBLAZE_ENDPOINT,
  BACKBLAZE_BUCKET: env.BACKBLAZE_BUCKET,
  BACKBLAZE_REGION: env.BACKBLAZE_REGION,
  BACKBLAZE_KEY_ID: env.BACKBLAZE_KEY_ID,
  BACKBLAZE_APPLICATION_KEY: env.BACKBLAZE_APPLICATION_KEY,
};
const missing = Object.entries(required)
  .filter(([, v]) => !v || v === "[SENSITIVE]")
  .map(([k]) => k);
if (missing.length) {
  console.error("Missing env:", missing.join(", "));
  process.exit(1);
}
if ((env.STORAGE_PROVIDER ?? "").toLowerCase() !== "b2") {
  console.error("STORAGE_PROVIDER must be b2 — invitation media is served from Backblaze.");
  process.exit(1);
}

// Must match src/lib/invitation-media.ts.
const ROUTE = "/api/public/invitation-media/";
const EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};
const MAX_EDGE = 2560;
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

const aws = new AwsClient({
  accessKeyId: env.BACKBLAZE_KEY_ID,
  secretAccessKey: env.BACKBLAZE_APPLICATION_KEY,
  service: "s3",
  region: env.BACKBLAZE_REGION,
});
const objUrl = (key) => `${env.BACKBLAZE_ENDPOINT}/${env.BACKBLAZE_BUCKET}/${encodeURI(key)}`;

const SB = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
};
async function sbGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: SB });
  if (!res.ok) throw new Error(`GET ${path.split("?")[0]} -> ${res.status} ${await res.text()}`);
  return res.json();
}

/** Turn one data: URL into stored bytes; returns the replacement link (or null to leave it). */
async function store(accountId, dataUrl) {
  const m = /^data:([\w/+.-]+)(;[^,]*)?,(.*)$/s.exec(dataUrl);
  if (!m || !/;base64/i.test(m[2] ?? "")) return null;
  let mime = m[1].toLowerCase();
  if (!EXT[mime]) return null; // SVG and anything else stay as they are
  let body = Buffer.from(m[3], "base64");

  if (mime.startsWith("image/") && mime !== "image/gif" && body.length > SHRINK_ABOVE_BYTES) {
    const img = sharp(body, { failOn: "none" }).rotate();
    const meta = await img.metadata();
    const resized = img.resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true });
    const out = meta.hasAlpha
      ? await resized.webp({ quality: 85 }).toBuffer()
      : await resized.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    if (out.length < body.length) {
      body = out;
      mime = meta.hasAlpha ? "image/webp" : "image/jpeg";
    }
  }

  const key = `invitations/${accountId}/${Date.now()}-${randomBytes(8).toString("hex")}.${EXT[mime]}`;
  if (APPLY) {
    const res = await aws.fetch(objUrl(key), {
      method: "PUT",
      headers: { "content-type": mime },
      body,
    });
    if (!res.ok) throw new Error(`PUT ${key} -> ${res.status} ${await res.text()}`);
  }
  return { url: `${ROUTE}${key}`, bytes: body.length };
}

/** Replace every data: URL inside `value` (deep), reusing one upload for repeated images. */
async function rewrite(value, accountId, cache, stats) {
  if (typeof value === "string") {
    if (!value.startsWith("data:")) return value;
    const hash = createHash("sha1").update(value).digest("hex");
    if (!cache.has(hash)) cache.set(hash, await store(accountId, value));
    const hit = cache.get(hash);
    if (!hit) {
      stats.skipped++;
      return value;
    }
    stats.moved++;
    stats.before += value.length;
    stats.after += hit.bytes;
    return hit.url;
  }
  if (Array.isArray(value)) {
    const out = [];
    for (const v of value) out.push(await rewrite(v, accountId, cache, stats));
    return out;
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = await rewrite(v, accountId, cache, stats);
    return out;
  }
  return value;
}

// The secondary_* columns exist only once the Invitation Pro migration has run.
let columns = "id,updated_at,builder_document,secondary_builder_document";
try {
  await sbGet(`invitation_accounts?select=${columns}&limit=1`);
} catch {
  columns = "id,updated_at,builder_document";
}

const ids = ONLY ? [ONLY] : [];
for (let offset = 0; !ONLY; offset += 1000) {
  const page = await sbGet(`invitation_accounts?select=id&order=id&limit=1000&offset=${offset}`);
  ids.push(...page.map((r) => r.id));
  if (page.length < 1000) break;
}
console.log(
  `${APPLY ? "APPLYING" : "Preview (no changes)"} — checking ${ids.length} invitation accounts…`,
);

const totals = { sites: 0, moved: 0, skipped: 0, before: 0, after: 0, conflicts: 0, failed: 0 };
for (const id of ids) {
  const [row] = await sbGet(`invitation_accounts?select=${columns}&id=eq.${id}`);
  if (!row) continue;
  const patch = {};
  const stats = { moved: 0, skipped: 0, before: 0, after: 0 };
  const cache = new Map();
  try {
    for (const col of ["builder_document", "secondary_builder_document"]) {
      const doc = row[col];
      if (!doc || !JSON.stringify(doc).includes('"data:')) continue;
      patch[col] = await rewrite(doc, id, cache, stats);
    }
  } catch (err) {
    totals.failed++;
    console.error(`  ${id}: failed — ${err.message}`);
    continue;
  }
  if (!stats.moved) continue;

  totals.sites++;
  for (const k of ["moved", "skipped", "before", "after"]) totals[k] += stats[k];
  const mb = (n) => (n / 1024 / 1024).toFixed(2);
  console.log(
    `  ${id}: ${stats.moved} file(s), ${mb(stats.before)} MB embedded → ${mb(stats.after)} MB stored`,
  );

  if (APPLY) {
    // Only if nobody saved this site since we read it; otherwise leave it for a re-run.
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/invitation_accounts?id=eq.${id}&updated_at=eq.${encodeURIComponent(row.updated_at)}`,
      {
        method: "PATCH",
        headers: { ...SB, "content-type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(patch),
      },
    );
    const written = res.ok ? await res.json() : [];
    if (!res.ok) {
      totals.failed++;
      console.error(`    write failed: ${res.status} ${await res.text()}`);
    } else if (!written.length) {
      totals.conflicts++;
      console.warn("    saved by its owner meanwhile — skipped; re-run to pick it up");
    }
  }
}

const mb = (n) => (n / 1024 / 1024).toFixed(1);
console.log(
  `\nDone. ${totals.sites} site(s), ${totals.moved} file(s): ${mb(totals.before)} MB embedded → ` +
    `${mb(totals.after)} MB in storage. Skipped ${totals.skipped} unsupported, ` +
    `${totals.conflicts} changed meanwhile, ${totals.failed} failed.` +
    (APPLY ? "" : "\nNothing was changed. Re-run with --apply to move them."),
);
