import { AwsClient } from "aws4fetch";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf-8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        process.env[key] = val;
      }
    }
  }
}

loadEnv();

async function setB2Cors() {
  const bucket = process.env.BACKBLAZE_BUCKET || "ryzion-media-dev";
  const endpoint = (
    process.env.BACKBLAZE_ENDPOINT || "https://s3.us-east-005.backblazeb2.com"
  ).replace(/\/+$/, "");
  const region = process.env.BACKBLAZE_REGION || "us-east-005";
  const keyId = process.env.BACKBLAZE_KEY_ID;
  const applicationKey = process.env.BACKBLAZE_APPLICATION_KEY;

  if (!keyId || !applicationKey) {
    console.error("Error: Missing BACKBLAZE_KEY_ID or BACKBLAZE_APPLICATION_KEY in .env");
    process.exit(1);
  }

  const client = new AwsClient({
    accessKeyId: keyId,
    secretAccessKey: applicationKey,
    service: "s3",
    region: region,
  });

  const corsXml = `<?xml version="1.0" encoding="UTF-8"?>
<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <CORSRule>
    <AllowedOrigin>*</AllowedOrigin>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedMethod>POST</AllowedMethod>
    <AllowedMethod>DELETE</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <MaxAgeSeconds>3600</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`;

  const contentMd5 = crypto.createHash("md5").update(corsXml, "utf8").digest("base64");
  const corsUrl = `${endpoint}/${bucket}?cors`;
  console.log(`Setting B2 CORS rules on ${corsUrl}...`);

  const response = await client.fetch(corsUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "application/xml",
      "Content-MD5": contentMd5,
    },
    body: corsXml,
  });

  if (response.ok) {
    console.log(
      `\x1b[32m✅ Backblaze B2 CORS rules updated successfully for bucket '${bucket}'!\x1b[0m`,
    );
  } else {
    const text = await response.text();
    console.error(`❌ Failed to set CORS rules (Status ${response.status}):`, text);
  }
}

setB2Cors().catch(console.error);
