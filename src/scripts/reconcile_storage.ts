/**
 * Reconcile storage_assets rows against objects actually present in the bucket.
 *
 * Drift happens in both directions:
 *   forward orphan  — a DB row whose object is missing. Renders as a broken tile
 *                     in the gallery and client portal, forever.
 *   reverse orphan  — an object with no DB row. Invisible to the app, still billed.
 *
 * DRY RUN BY DEFAULT. Nothing is deleted unless you pass --prune-rows.
 * This never deletes bucket objects: those are customer files, and a missing DB
 * row is far more likely to mean drift than garbage.
 *
 *   npx tsx src/scripts/reconcile_storage.ts                # report only
 *   npx tsx src/scripts/reconcile_storage.ts --prune-rows   # delete forward orphans
 */
import fs from "node:fs";
import path from "node:path";
import { AwsClient } from "aws4fetch";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnv();

const PRUNE = process.argv.includes("--prune-rows");

async function main() {
  const { supabaseAdmin } = await import("../integrations/supabase/client.server");

  const bucket = process.env.BACKBLAZE_BUCKET;
  const endpoint = (process.env.BACKBLAZE_ENDPOINT ?? "").replace(/\/+$/, "");
  if (!bucket || !endpoint) {
    console.error("BACKBLAZE_BUCKET / BACKBLAZE_ENDPOINT not set — nothing to reconcile.");
    process.exit(1);
  }

  const client = new AwsClient({
    accessKeyId: process.env.BACKBLAZE_KEY_ID!,
    secretAccessKey: process.env.BACKBLAZE_APPLICATION_KEY!,
    service: "s3",
    region: process.env.BACKBLAZE_REGION!,
  });

  console.log(`bucket: ${bucket}  (${PRUNE ? "PRUNE MODE" : "dry run"})\n`);

  // Page explicitly. PostgREST caps a single response at 1000 rows, so an
  // unbounded select silently truncates: forward-orphan detection would cover
  // only the first page, and every object belonging to the rows beyond it would
  // be reported as a reverse orphan that does not exist. Harmless on dev's two
  // rows, wrong everywhere it matters.
  const PAGE = 1000;
  type AssetRow = {
    id: string;
    original_name: string | null;
    path: string;
    album_id: string | null;
    organization_id: string | null;
    created_at: string;
  };
  const assets: AssetRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabaseAdmin
      .from("storage_assets")
      .select("id,original_name,path,album_id,organization_id,created_at")
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    assets.push(...(data as AssetRow[]));
    if (data.length < PAGE) break;
  }

  // Page through every object in the bucket.
  const keys = new Set<string>();
  let token: string | undefined;
  do {
    const url =
      `${endpoint}/${bucket}?list-type=2&max-keys=1000` +
      (token ? `&continuation-token=${encodeURIComponent(token)}` : "");
    const res = await client.fetch(url);
    if (!res.ok) throw new Error(`bucket list failed [${res.status}]`);
    const body = await res.text();
    for (const m of body.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.add(m[1]);
    token = body.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/)?.[1];
  } while (token);

  const forward = assets.filter((a) => !keys.has(a.path));
  const dbPaths = new Set(assets.map((a) => a.path));
  const reverse = [...keys].filter((k) => !dbPaths.has(k));

  console.log(`db rows: ${assets.length}   bucket objects: ${keys.size}\n`);

  console.log(`forward orphans — db row, object missing (${forward.length}):`);
  for (const a of forward) {
    console.log(`  ${a.id}  ${a.original_name}`);
    console.log(
      `    org=${a.organization_id ?? "-"} album=${a.album_id ?? "-"} created=${a.created_at}`,
    );
    console.log(`    ${a.path}`);
  }
  if (!forward.length) console.log("  none");

  console.log(`\nreverse orphans — object, no db row (${reverse.length}):`);
  reverse.forEach((k) => console.log(`  ${k}`));
  if (!reverse.length) console.log("  none");

  if (!PRUNE) {
    console.log(
      forward.length
        ? `\nDry run. Re-run with --prune-rows to delete the ${forward.length} forward orphan row(s).`
        : "\nNothing to prune.",
    );
    return;
  }

  if (!forward.length) {
    console.log("\nNothing to prune.");
    return;
  }

  // Chunk the delete: `.in()` becomes a query-string filter, and UUIDs are ~37
  // bytes each, so even a few hundred overflows the request-line limit long
  // before Postgres cares. 100 keeps the URL near 4 KB.
  const DELETE_CHUNK = 100;
  const ids = forward.map((a) => a.id);
  for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
    const chunk = ids.slice(i, i + DELETE_CHUNK);
    const { error: delErr } = await supabaseAdmin.from("storage_assets").delete().in("id", chunk);
    if (delErr) throw new Error(`prune failed: ${delErr.message}`);
  }
  console.log(`\nDeleted ${ids.length} forward orphan row(s). Bucket objects untouched.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
