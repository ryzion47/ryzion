/**
 * Sets CORS rules on a Backblaze B2 bucket, via the B2 Native API.
 *
 * Two things force this shape, both learned the hard way against ryzion-prod:
 *
 * 1. Every canned rule the B2 web console offers is download-only. After picking
 *    "share with all HTTPS origins", the endpoint answered:
 *
 *      OPTIONS ?Access-Control-Request-Method: GET  -> 200, allow-methods: GET
 *      OPTIONS ?Access-Control-Request-Method: PUT  -> 403, no CORS headers
 *
 *    Browser uploads go straight to B2 with a presigned PUT (signPut in
 *    src/storage/backblaze.provider.ts), so a GET-only policy blocks every upload
 *    while downloads look perfectly healthy. The browser only reports "no
 *    Access-Control-Allow-Origin" and never mentions which method was refused.
 *
 * 2. Once the console has written rules, they are B2 *native* rules, and the S3
 *    API refuses to touch them: "The bucket contains B2 Native CORS rules. Please
 *    use B2 Native API instead." So this uses the native API, which also happens
 *    to be the only one that can express s3_put.
 *
 * Reads never need any of this — they go through the media Worker, which sets its
 * own CORS headers. These rules exist purely so the browser may upload.
 *
 *   B2_BUCKET=ryzion-prod B2_KEY_ID=... B2_APPLICATION_KEY=... \
 *     node scripts/set-bucket-cors.mjs
 *
 * The key must carry writeBuckets — the app's read/write key, not the Worker's
 * read-only one. keyID and applicationKey must be halves of the SAME key, or B2
 * answers SignatureDoesNotMatch, which reads like a permissions problem and is not.
 */
const required = ["B2_BUCKET", "B2_KEY_ID", "B2_APPLICATION_KEY"];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables:\n  ${missing.join("\n  ")}`);
  process.exit(1);
}

const bucketName = process.env.B2_BUCKET;

/**
 * Origins that perform browser uploads. Enumerated rather than "*": the bucket
 * holds customers' photographs, and the security page claims media is private and
 * scoped. Add an origin here when a new host starts uploading.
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

const basic = Buffer.from(
  `${process.env.B2_KEY_ID}:${process.env.B2_APPLICATION_KEY}`,
  "utf8",
).toString("base64");

const authRes = await fetch("https://api.backblazeb2.com/b2api/v3/b2_authorize_account", {
  headers: { Authorization: `Basic ${basic}` },
});
if (!authRes.ok) {
  console.error(`\nAuthorize failed (HTTP ${authRes.status}):\n${await authRes.text()}`);
  console.error("\nA 401 here means the keyID and applicationKey are not from the same key.");
  process.exit(1);
}
const auth = await authRes.json();
const api = auth.apiInfo.storageApi;

// A bucket-restricted key already names its bucket; an account-wide key has to look it up.
let bucketId = api.bucketId;
if (!bucketId) {
  const listRes = await fetch(`${api.apiUrl}/b2api/v3/b2_list_buckets`, {
    method: "POST",
    headers: { Authorization: auth.authorizationToken, "Content-Type": "application/json" },
    body: JSON.stringify({ accountId: auth.accountId, bucketName }),
  });
  const list = await listRes.json();
  bucketId = list.buckets?.[0]?.bucketId;
  if (!bucketId) {
    console.error(`\nCould not resolve a bucketId for "${bucketName}".`);
    process.exit(1);
  }
} else if (api.bucketName && api.bucketName !== bucketName) {
  console.error(
    `\nThis key is restricted to bucket "${api.bucketName}", but B2_BUCKET is "${bucketName}".`,
  );
  process.exit(1);
}

// s3_* because the app signs with SigV4 against the S3-compatible endpoint. The
// b2_* upload operations are deliberately absent: nothing here uses that API.
const corsRules = [
  {
    corsRuleName: "ryzionBrowserUploads",
    allowedOrigins: ORIGINS,
    allowedOperations: ["s3_put", "s3_post", "s3_get", "s3_head", "s3_delete"],
    allowedHeaders: ["*"],
    exposeHeaders: ["etag"],
    maxAgeSeconds: 3600,
  },
];

console.log(`Setting CORS on "${bucketName}" for:\n${ORIGINS.map((o) => `  ${o}`).join("\n")}`);

const res = await fetch(`${api.apiUrl}/b2api/v3/b2_update_bucket`, {
  method: "POST",
  headers: { Authorization: auth.authorizationToken, "Content-Type": "application/json" },
  body: JSON.stringify({ accountId: auth.accountId, bucketId, corsRules }),
});

if (!res.ok) {
  console.error(`\nFailed (HTTP ${res.status}):\n${await res.text()}`);
  process.exit(1);
}

const s3 = api.s3ApiUrl ?? "https://s3.us-east-005.backblazeb2.com";

console.log(`\n✅ CORS applied to "${bucketName}".`);
console.log("\nVerify the preflight that actually matters — PUT, not GET:\n");
console.log(
  `  curl -sSI -X OPTIONS "${s3}/${bucketName}/probe.jpg" \\\n` +
    `    -H "Origin: ${ORIGINS[2]}" -H "Access-Control-Request-Method: PUT" | grep -i access-control`,
);
console.log("\nLook for PUT in access-control-allow-methods. Changes take about a minute.");
