import { createClient } from "@supabase/supabase-js";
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

const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = createClient(supabaseUrl, serviceKey);

async function check() {
  console.log("Checking columns of crm_leads...");
  const { data: lead } = await supabase.from("crm_leads").select("*").limit(1);
  if (lead && lead.length > 0) {
    console.log("crm_leads keys:", Object.keys(lead[0]));
    console.log("crm_leads values:", lead[0]);
  } else {
    console.log("No crm_leads record found to inspect.");
  }

  console.log("Checking columns of invitation_accounts...");
  const { data: invite } = await supabase.from("invitation_accounts").select("*").limit(1);
  if (invite && invite.length > 0) {
    console.log("invitation_accounts keys:", Object.keys(invite[0]));
    console.log("invitation_accounts values:", invite[0]);
  } else {
    console.log("No invitation_accounts record found to inspect.");
  }
}

check().catch(console.error);
