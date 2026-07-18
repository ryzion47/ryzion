/**
 * fix_invitation_onboarding.js
 *
 * One-time development script to repair INVITATION users who are missing:
 *   - profiles.onboarded_at
 *   - a row in invitation_accounts
 *
 * This mirrors the SQL migration but can be run locally via `node`.
 *
 * Usage:
 *   node src/scripts/fix_invitation_onboarding.js
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Parse .env manually
const envPath = path.resolve(__dirname, '../../.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const envVars = {};
for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf('=');
  if (idx === -1) continue;
  const key = trimmed.slice(0, idx).trim();
  let val = trimmed.slice(idx + 1).trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1);
  }
  envVars[key] = val;
}

const supabaseUrl = envVars.SUPABASE_URL || envVars.VITE_SUPABASE_URL;
const serviceKey = envVars.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);

async function run() {
  console.log('=== Fix Invitation Onboarding ===\n');

  // 1. Find INVITATION profiles missing onboarded_at
  const { data: needsOnboarding, error: err1 } = await supabase
    .from('profiles')
    .select('id, email, full_name, user_type, onboarded_at')
    .eq('user_type', 'INVITATION')
    .is('onboarded_at', null);

  if (err1) {
    console.error('Error fetching profiles:', err1.message);
    return;
  }

  console.log(`Found ${needsOnboarding?.length || 0} INVITATION user(s) with missing onboarded_at.\n`);

  for (const p of (needsOnboarding || [])) {
    console.log(`  Fixing profile: ${p.email || p.id}`);

    // Set onboarded_at
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({ onboarded_at: new Date().toISOString() })
      .eq('id', p.id);

    if (updateErr) {
      console.error(`    ✗ Failed to set onboarded_at: ${updateErr.message}`);
      continue;
    }
    console.log(`    ✓ onboarded_at set`);

    // Check if invitation_accounts row exists
    const { data: existingAccount } = await supabase
      .from('invitation_accounts')
      .select('id')
      .eq('user_id', p.id)
      .maybeSingle();

    if (!existingAccount) {
      const slug = 'wedding-' + p.id.replace(/-/g, '').slice(0, 16);
      const firstName = p.full_name?.split(' ')[0] || 'Bride';

      const threeMonthsLater = new Date();
      threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);
      const eventDate = threeMonthsLater.toISOString().split('T')[0];

      const { error: insertErr } = await supabase
        .from('invitation_accounts')
        .insert({
          user_id: p.id,
          bride_name: firstName,
          groom_name: 'Groom',
          event_date: eventDate,
          slug,
          status: 'draft',
          payment_status: 'pending',
        });

      if (insertErr) {
        console.error(`    ✗ Failed to create invitation_accounts row: ${insertErr.message}`);
      } else {
        console.log(`    ✓ invitation_accounts row created (slug: ${slug})`);
      }
    } else {
      console.log(`    ✓ invitation_accounts row already exists`);
    }
  }

  // 2. Also check for INVITATION users who HAVE onboarded_at but are missing invitation_accounts
  const { data: onboardedButMissing, error: err2 } = await supabase
    .from('profiles')
    .select('id, email, full_name')
    .eq('user_type', 'INVITATION')
    .not('onboarded_at', 'is', null);

  if (!err2) {
    for (const p of (onboardedButMissing || [])) {
      const { data: existing } = await supabase
        .from('invitation_accounts')
        .select('id')
        .eq('user_id', p.id)
        .maybeSingle();

      if (!existing) {
        console.log(`  Creating missing invitation_accounts for onboarded user: ${p.email || p.id}`);
        const slug = 'wedding-' + p.id.replace(/-/g, '').slice(0, 16);
        const firstName = p.full_name?.split(' ')[0] || 'Bride';
        const threeMonthsLater = new Date();
        threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);

        await supabase
          .from('invitation_accounts')
          .insert({
            user_id: p.id,
            bride_name: firstName,
            groom_name: 'Groom',
            event_date: threeMonthsLater.toISOString().split('T')[0],
            slug,
            status: 'draft',
            payment_status: 'pending',
          });
        console.log(`    ✓ Created (slug: ${slug})`);
      }
    }
  }

  console.log('\n=== Done ===');
}

run().catch(console.error);
