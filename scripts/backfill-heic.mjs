// One-time HEIC backfill.
//
// HEIC can't be decoded in the Vercel derivative pipeline (the only dependency-free decoder is
// libheif WASM, which won't bundle there — see src/lib/storage/derivatives.server.ts). New uploads
// are converted to JPEG in the browser (upload-context.tsx); this script fixes HEICs that were
// uploaded BEFORE that, by decoding them here (heic-convert) and uploading thumb/webp derivatives.
//
// Usage (run from the repo root, with the TARGET environment's .env loaded):
//   set -a && source .env && set +a && node scripts/backfill-heic.mjs
//
// Required env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BACKBLAZE_ENDPOINT, BACKBLAZE_BUCKET,
//               BACKBLAZE_REGION, BACKBLAZE_KEY_ID, BACKBLAZE_APPLICATION_KEY.
// Idempotent: safe to re-run (it overwrites each HEIC's derivatives).

import { AwsClient } from "aws4fetch";
import heicConvert from "heic-convert";
import sharp from "sharp";

const env = process.env;
const required = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "BACKBLAZE_ENDPOINT",
  "BACKBLAZE_BUCKET",
  "BACKBLAZE_REGION",
  "BACKBLAZE_KEY_ID",
  "BACKBLAZE_APPLICATION_KEY",
];
const missing = required.filter((k) => !env[k]);
if (missing.length) {
  console.error("Missing env:", missing.join(", "));
  process.exit(1);
}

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
const sbGet = async (p) =>
  (await fetch(`${env.SUPABASE_URL}/rest/v1/${p}`, { headers: SB })).json();
const sbPatch = (p, body) =>
  fetch(`${env.SUPABASE_URL}/rest/v1/${p}`, {
    method: "PATCH",
    headers: { ...SB, "content-type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(body),
  });

// Must match DERIVATIVE_SPECS + derivativeKey in src/lib/storage/derivatives.server.ts.
const SPECS = { thumb: { maxEdge: 480, quality: 72 }, webp: { maxEdge: 1800, quality: 80 } };
const derivativeKey = (originalPath, assetId, kind) => {
  const dir = originalPath.includes("/")
    ? originalPath.slice(0, originalPath.lastIndexOf("/"))
    : "";
  return `${dir ? dir + "/" : ""}derivatives/${assetId}/${kind}.webp`;
};

const putDerivative = async (key, body) => {
  const res = await aws.fetch(objUrl(key), {
    method: "PUT",
    headers: { "content-type": "image/webp" },
    body,
  });
  if (!res.ok) throw new Error(`PUT ${key} -> ${res.status} ${await res.text()}`);
};

const heic = await sbGet("storage_assets?mime=eq.image/heic&select=id,path,derivatives&limit=5000");
console.log(`backfilling ${heic.length} HEIC assets...`);

let ok = 0;
let fail = 0;
for (const a of heic) {
  try {
    const getRes = await aws.fetch(objUrl(a.path));
    if (!getRes.ok) throw new Error(`GET original -> ${getRes.status}`);
    const heicBuf = Buffer.from(await getRes.arrayBuffer());
    const jpeg = Buffer.from(await heicConvert({ buffer: heicBuf, format: "JPEG", quality: 0.92 }));

    const derivatives = {
      ...(a.derivatives && typeof a.derivatives === "object" ? a.derivatives : {}),
    };
    for (const kind of ["thumb", "webp"]) {
      const spec = SPECS[kind];
      const out = await sharp(jpeg)
        .rotate()
        .resize({
          width: spec.maxEdge,
          height: spec.maxEdge,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: spec.quality, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      const key = derivativeKey(a.path, a.id, kind);
      await putDerivative(key, new Uint8Array(out.data));
      derivatives[kind] = {
        path: key,
        bytes: out.info.size,
        width: out.info.width,
        height: out.info.height,
        contentType: "image/webp",
      };
    }

    await sbPatch(`storage_assets?id=eq.${a.id}`, {
      derivatives,
      thumb_status: "ready",
      webp_status: "ready",
    });
    await sbPatch(`storage_pipeline_jobs?asset_id=eq.${a.id}&kind=in.(thumb,webp)`, {
      status: "ready",
      error: null,
    });
    ok++;
    process.stdout.write(`\r  done ${ok}/${heic.length}`);
  } catch (e) {
    fail++;
    console.log(`\n  FAIL ${a.id}: ${e.message}`);
  }
}
console.log(`\nbackfill complete: ${ok} ok, ${fail} failed`);
