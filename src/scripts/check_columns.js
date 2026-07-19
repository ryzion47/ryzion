/**
 * Quick check: list columns on invitation_accounts table.
 * Usage: node src/scripts/check_columns.js
 */
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

async function run() {
  const { data, error } = await supabase.from("invitation_accounts").select("*").limit(1);
  if (error) {
    console.error("Error:", error.message);
  } else {
    console.log("Record keys:", data[0] ? Object.keys(data[0]) : "No records found");
    if (data[0]) {
      console.log("Sample record:", JSON.stringify(data[0], null, 2));
    }
  }
}
run();
