/**
 * Run the human-friendly URLs migration against the remote Supabase database.
 *
 * This script reads the migration SQL file and applies it via the Supabase
 * Management API. It requires the SUPABASE_ACCESS_TOKEN environment variable
 * (generate one at https://supabase.com/dashboard/account/tokens).
 *
 * Usage:
 *   SUPABASE_ACCESS_TOKEN=<token> node src/scripts/run-migration.js
 *
 * Alternatively, paste the SQL from:
 *   supabase/migrations/20260719183000_human_friendly_urls.sql
 * directly into the Supabase SQL Editor at:
 *   https://supabase.com/dashboard/project/wjgkbnbofipzkprcooyu/sql/new
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env
const envContent = fs.readFileSync(path.resolve(__dirname, "../../.env"), "utf8");
const env = {};
envContent.split("\n").forEach((line) => {
  const parts = line.split("=");
  if (parts.length >= 2) {
    const key = parts[0].trim();
    const val = parts
      .slice(1)
      .join("=")
      .trim()
      .replace(/^"(.*)"$/, "$1");
    env[key] = val;
  }
});

const accessToken = process.env.SUPABASE_ACCESS_TOKEN || env.SUPABASE_ACCESS_TOKEN;
const projectRef = "wjgkbnbofipzkprcooyu"; // from supabase/config.toml

if (!accessToken) {
  console.log("╔════════════════════════════════════════════════════════════════╗");
  console.log("║  SUPABASE_ACCESS_TOKEN is not set.                            ║");
  console.log("║                                                               ║");
  console.log("║  Option 1: Generate a token at:                               ║");
  console.log("║    https://supabase.com/dashboard/account/tokens              ║");
  console.log("║  Then run:                                                    ║");
  console.log("║    SUPABASE_ACCESS_TOKEN=<token> node src/scripts/run-migration.js ║");
  console.log("║                                                               ║");
  console.log("║  Option 2: Copy the SQL below and paste into:                 ║");
  console.log(`║    https://supabase.com/dashboard/project/${projectRef}/sql/new ║`);
  console.log("╚════════════════════════════════════════════════════════════════╝");
  console.log("");

  const sqlPath = path.resolve(
    __dirname,
    "../../supabase/migrations/20260719183000_human_friendly_urls.sql",
  );
  const sql = fs.readFileSync(sqlPath, "utf8");
  console.log("--- SQL Migration Content ---\n");
  console.log(sql);
  console.log("\n--- End SQL ---");
  process.exit(0);
}

async function runMigration() {
  const sqlPath = path.resolve(
    __dirname,
    "../../supabase/migrations/20260719183000_human_friendly_urls.sql",
  );
  const sql = fs.readFileSync(sqlPath, "utf8");

  console.log(`Running migration against project: ${projectRef}...`);

  const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: sql }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`Migration failed (${res.status}):`, text);
    process.exit(1);
  }

  const result = await res.json();
  console.log("✓ Migration executed successfully!");
  console.log("Result:", JSON.stringify(result, null, 2));
}

runMigration().catch((e) => {
  console.error("Unhandled error:", e);
  process.exit(1);
});
