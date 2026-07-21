import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env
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

if (!supabaseUrl || !serviceKey) {
  console.error("Error: Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);

async function run() {
  const args = process.argv.slice(2);
  let email = null;
  let planArg = "publish";
  let reset = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--email") {
      email = args[i + 1];
    } else if (args[i] === "--plan") {
      planArg = args[i + 1];
    } else if (args[i] === "--reset" || args[i] === "--deactivate") {
      reset = true;
    }
  }

  if (!email) {
    console.error(
      "Usage: node src/scripts/dev-activate-plan.js --email <email> [--plan <publish|premium>] [--reset]",
    );
    process.exit(1);
  }

  console.log(`Connecting to database...`);

  // 1. Find user profile by email
  const { data: profile, error: profErr } = await supabase
    .from("profiles")
    .select("id, email, full_name, user_type")
    .eq("email", email)
    .maybeSingle();

  if (profErr || !profile) {
    console.error(`Error: User profile not found for email '${email}'`);
    process.exit(1);
  }

  console.log(`Found user: ${profile.full_name} (${profile.email}) [ID: ${profile.id}]`);

  // 2. Find or create invitation_accounts
  let { data: account, error: accErr } = await supabase
    .from("invitation_accounts")
    .select("*")
    .eq("user_id", profile.id)
    .maybeSingle();

  if (accErr) {
    console.error("Error fetching invitation account:", accErr.message);
    process.exit(1);
  }

  if (!account) {
    console.log(`No invitation account found. Creating a default draft account...`);
    const slug = "wedding-" + profile.id.replace(/-/g, "").slice(0, 16);
    const firstName = profile.full_name?.split(" ")[0] || "Bride";
    const nameParts = (profile.full_name || "Bride & Groom").split("&").map((s) => s.trim());
    const publicSlug =
      (nameParts.join("-") || "wedding")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 50) || slug;
    const threeMonthsLater = new Date();
    threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);

    let newAcc = null;
    let insertErr = null;

    // First try with the new columns
    const { data: firstAcc, error: firstInsertErr } = await supabase
      .from("invitation_accounts")
      .insert({
        user_id: profile.id,
        bride_name: firstName,
        groom_name: "Groom",
        event_date: threeMonthsLater.toISOString().split("T")[0],
        slug,
        status: "draft",
        payment_status: "pending",
        public_slug: publicSlug,
        website_name: profile.full_name || "Wedding",
        slug_status: "draft",
      })
      .select("*")
      .single();

    if (
      firstInsertErr &&
      (firstInsertErr.message.includes("public_slug") || firstInsertErr.message.includes("column"))
    ) {
      // Fallback if schema doesn't have the new columns yet
      console.log(
        "Database schema not fully migrated yet. Using legacy columns fallback for account creation.",
      );
      const { data: fallbackAcc, error: fallbackInsertErr } = await supabase
        .from("invitation_accounts")
        .insert({
          user_id: profile.id,
          bride_name: firstName,
          groom_name: "Groom",
          event_date: threeMonthsLater.toISOString().split("T")[0],
          slug,
          status: "draft",
          payment_status: "pending",
        })
        .select("*")
        .single();
      newAcc = fallbackAcc;
      insertErr = fallbackInsertErr;
    } else {
      newAcc = firstAcc;
      insertErr = firstInsertErr;
    }

    if (insertErr || !newAcc) {
      console.error("Error creating invitation account:", insertErr?.message);
      process.exit(1);
    }
    account = newAcc;
    console.log(`Created invitation account (slug: ${slug})`);
  }

  if (reset) {
    console.log(`\n=== Resetting Account Plan to Pending ===`);

    // Update account back to draft and pending
    const { error: resetAccErr } = await supabase
      .from("invitation_accounts")
      .update({
        payment_status: "pending",
        selected_plan: null,
        status: "draft",
        published_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", account.id);

    if (resetAccErr) {
      console.error("Failed to reset invitation account:", resetAccErr.message);
      process.exit(1);
    }

    // Delete existing orders for this account
    const { error: delOrdersErr } = await supabase
      .from("invitation_orders")
      .delete()
      .eq("invitation_account_id", account.id);

    if (delOrdersErr) {
      console.error("Failed to delete orders:", delOrdersErr.message);
      process.exit(1);
    }

    console.log(`Successfully reset account to free tier/pending!`);
    process.exit(0);
  }

  // Map input plan to standardized plan and amount
  let selectedPlan = "STANDARD";
  let amount = 499;

  const normalizedPlan = planArg.toLowerCase();
  if (normalizedPlan === "premium" || normalizedPlan === "premium_plan") {
    selectedPlan = "PREMIUM";
    amount = 899;
  }

  console.log(`\n=== Simulating Payment & Activating Plan (${selectedPlan} - ₹${amount}) ===`);

  const razorpayOrderId = "order_simulated_" + Math.random().toString(36).substring(2, 10);
  const razorpayPaymentId = "pay_simulated_" + Math.random().toString(36).substring(2, 10);

  // 1. Create a paid transaction order in the database
  const { data: order, error: orderErr } = await supabase
    .from("invitation_orders")
    .insert({
      invitation_account_id: account.id,
      plan: selectedPlan,
      amount: amount,
      payment_status: "paid",
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      paid_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (orderErr || !order) {
    console.error("Error creating paid transaction order:", orderErr?.message);
    process.exit(1);
  }
  console.log(`✓ Paid Order created in 'invitation_orders' [Order ID: ${order.id}]`);
  console.log(`  Razorpay Order ID: ${razorpayOrderId}`);
  console.log(`  Razorpay Payment ID: ${razorpayPaymentId}`);

  // 2. Activate the plan on the invitation account
  const updateFields = {
    payment_status: "paid",
    selected_plan: selectedPlan,
    updated_at: new Date().toISOString(),
  };

  const fallbackSlug = (account.bride_name + "-" + account.groom_name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

  // Try first update with all new fields
  const { error: firstErr } = await supabase
    .from("invitation_accounts")
    .update({
      ...updateFields,
      slug_status: "reserved",
      public_slug: account.public_slug || fallbackSlug || account.slug,
      website_name: account.website_name || account.bride_name + " & " + account.groom_name,
    })
    .eq("id", account.id);

  let updAccErr = firstErr;

  if (
    firstErr &&
    (firstErr.message.includes("public_slug") || firstErr.message.includes("column"))
  ) {
    // Fall back to legacy fields only
    console.log(
      "Database schema not fully migrated yet. Using legacy columns fallback for plan activation.",
    );
    const { error: secondErr } = await supabase
      .from("invitation_accounts")
      .update(updateFields)
      .eq("id", account.id);
    updAccErr = secondErr;
  }

  if (updAccErr) {
    console.error("Error activating plan on invitation account:", updAccErr.message);
    process.exit(1);
  }
  console.log(
    `✓ Plan activated in 'invitation_accounts' [Payment Status: paid, Selected Plan: ${selectedPlan}]`,
  );
  console.log(`\n=== Plan Activation Completed Successfully! ===`);
}

run().catch((e) => {
  console.error("Unhandled error:", e);
  process.exit(1);
});
