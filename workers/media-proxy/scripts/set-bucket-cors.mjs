/**
 * Sets CORS rules on a Backblaze B2 bucket via the S3 API.
 *
 * Why this exists: B2's web console can only apply canned rules, and every one of
 * them is download-only. Confirmed against ryzion-prod after selecting "share with
 * all HTTPS origins":
 *
 *   OPTIONS ... Access-Control-Request-Method: GET  -> 200, allow-methods: GET
 *   OPTIONS ... Access-Control-Request-Method: PUT  -> 403, no CORS headers
 *
 * Browser uploads go straight to B2 with a presigned PUT (see signPut in
 * src/storage/backblaze.provider.ts), so a GET-only policy blocks every upload at
 * the preflight while downloads look fine. The console itself says custom rules
 * need the CLI; this is that, over the S3 API instead.
 *
 * Reads never need these rules — they go through the media Worker, which sets its
 * own CORS headers. This is purely about uploads.
 *
 * Credentials come from the environment and are never arguments, so they stay out
 * of shell history. Nothing is defaulted: pointing this at the wrong bucket is the
 * one mistake worth making impossible.
 *
 *   B2_BUCKET=ryzion-prod \
 *   B2_ENDPOINT=https://s3.us-east-005.backblazeb2.com \
 *   B2_REGION=us-east-005 \
 *   B2_KEY_ID=... B2_APPLICATION_KEY=... \
 *   node scripts/set-bucket-cors.mjs
 *
 * The key must be able to write bucket settings — that is the app's read/write
 * key, not the Worker's read-only one.
 */
import crypto from "node:crypto";
import { AwsClient } from "aws4fetch";

const required = ["B2_BUCKET", "B2_ENDPOINT", "B2_REGION", "B2_KEY_ID", "B2_APPLICATION_KEY"];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables:\n  ${missing.join("\n  ")}`);
  process.exit(1);
}

const bucket = process.env.B2_BUCKET;
const endpoint = process.env.B2_ENDPOINT.replace(/\/+$/, "");
const region = process.env.B2_REGION;

/**
 * Origins that perform browser uploads. Listed explicitly rather than "*": the
 * bucket holds customers' photographs, and a wildcard is a claim the security
 * page would then have to soften. Add an origin here when a new host uploads.
 */
const ORIGINS = process.env.B2_CORS_ORIGINS
  ? process.env.B2_CORS_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : [
      "https://ryzionos.com",
      "https://app.ryzionos.com",
      "https://studio.ryzionos.com",
      "https://client.ryzionos.com",
      "https://invitation.ryzionos.com",
      "https://login.ryzionos.com",
    ];

// PUT and POST are the upload path; GET/HEAD are harmless and make direct reads
// work if the Worker is ever bypassed. DELETE covers in-app removal.
const corsXml = `<?xml version="1.0" encoding="UTF-8"?>
<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <CORSRule>
${ORIGINS.map((o) => `    <AllowedOrigin>${o}</AllowedOrigin>`).join("\n")}
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedMethod>POST</AllowedMethod>
    <AllowedMethod>DELETE</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <MaxAgeSeconds>3600</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`;

const client = new AwsClient({
  accessKeyId: process.env.B2_KEY_ID,
  secretAccessKey: process.env.B2_APPLICATION_KEY,
  service: "s3",
  region,
});

console.log(`Setting CORS on bucket "${bucket}" for:\n${ORIGINS.map((o) => `  ${o}`).join("\n")}`);

const res = await client.fetch(`${endpoint}/${bucket}?cors`, {
  method: "PUT",
  headers: {
    "Content-Type": "application/xml",
    "Content-MD5": crypto.createHash("md5").update(corsXml, "utf8").digest("base64"),
  },
  body: corsXml,
});

if (!res.ok) {
  console.error(`\nFailed (HTTP ${res.status}):\n${await res.text()}`);
  process.exit(1);
}

console.log(`\n✅ CORS applied to "${bucket}".`);
console.log("Verify the preflight that actually matters — PUT, not GET:\n");
console.log(
  `  curl -sSI -X OPTIONS "${endpoint}/${bucket}/probe.jpg" \\\n` +
    `    -H "Origin: ${ORIGINS[0]}" -H "Access-Control-Request-Method: PUT" | grep -i access-control`,
);
