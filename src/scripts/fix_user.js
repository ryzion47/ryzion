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
  // 1. Get all auth users
  const {
    data: { users },
    error: authErr,
  } = await supabase.auth.admin.listUsers();
  if (authErr) {
    console.error("Error fetching auth users:", authErr);
    return;
  }

  console.log(`Found ${users.length} auth users. Syncing profiles...`);

  for (const user of users) {
    // Check if profile exists
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile) {
      console.log(`Syncing profile for: ${user.email}`);
      const { error: insErr } = await supabase.from("profiles").insert({
        id: user.id,
        email: user.email,
        full_name: user.user_metadata?.full_name || user.email,
        user_type: "INVITATION", // Mark as invitation user
        onboarded_at: new Date().toISOString(),
      });

      if (insErr) {
        console.error(`Failed to insert profile for ${user.email}:`, insErr);
      }
    } else {
      // Update existing profile user_type to INVITATION if it is null
      console.log(`Profiles exists for ${user.email}, updating user_type to INVITATION`);
      await supabase
        .from("profiles")
        .update({
          user_type: "INVITATION",
          onboarded_at: new Date().toISOString(),
        })
        .eq("id", user.id);
    }
  }

  console.log("User synchronization complete.");
}
run();
