import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
const supabase = createClient(supabaseUrl, serviceKey);

async function run() {
  console.log('=== Repairing User Roles and Types ===\n');

  // Find admin@eternalinvite.com profile
  const { data: adminProfile } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', 'admin@eternalinvite.com')
    .maybeSingle();

  if (adminProfile) {
    console.log(`Found admin@eternalinvite.com profile (ID: ${adminProfile.id})`);
    
    // Set user_type to STUDIO (or it could be null/Studio for platform admins)
    const { error: typeErr } = await supabase
      .from('profiles')
      .update({ 
        user_type: 'STUDIO',
        studio: 'Ryzion Admin Platform'
      })
      .eq('id', adminProfile.id);

    if (typeErr) console.error('Error updating admin profile user_type:', typeErr.message);
    else console.log('Updated admin profile user_type to STUDIO');

    // Ensure they have the superadmin role in user_roles
    const { data: existingRoles } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', adminProfile.id);

    const hasSuperadmin = existingRoles?.some(r => r.role === 'superadmin');
    if (!hasSuperadmin) {
      const { error: roleErr } = await supabase
        .from('user_roles')
        .upsert({ user_id: adminProfile.id, role: 'superadmin' });
        
      if (roleErr) console.error('Error inserting superadmin role:', roleErr.message);
      else console.log('Assigned superadmin role to admin@eternalinvite.com');
    } else {
      console.log('admin@eternalinvite.com already has superadmin role');
    }

    // Delete invitation account for admin if any
    const { error: delErr } = await supabase
      .from('invitation_accounts')
      .delete()
      .eq('user_id', adminProfile.id);

    if (delErr) console.error('Error deleting admin invitation account:', delErr.message);
    else console.log('Cleaned up any invitation account for admin');
  }

  // Find studio@demo.com profile
  const { data: studioProfile } = await supabase
    .from('profiles')
    .select('id')
    .eq('email', 'studio@demo.com')
    .maybeSingle();

  if (studioProfile) {
    console.log(`Found studio@demo.com profile (ID: ${studioProfile.id})`);
    
    // Set user_type to STUDIO
    const { error: typeErr } = await supabase
      .from('profiles')
      .update({ 
        user_type: 'STUDIO',
        studio: 'Lens & Light Studio'
      })
      .eq('id', studioProfile.id);

    if (typeErr) console.error('Error updating studio profile user_type:', typeErr.message);
    else console.log('Updated studio profile user_type to STUDIO');

    // Ensure they have the admin role in user_roles
    const { data: existingRoles } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', studioProfile.id);

    const hasAdmin = existingRoles?.some(r => r.role === 'admin');
    if (!hasAdmin) {
      const { error: roleErr } = await supabase
        .from('user_roles')
        .upsert({ user_id: studioProfile.id, role: 'admin' });
        
      if (roleErr) console.error('Error inserting admin role:', roleErr.message);
      else console.log('Assigned admin role to studio@demo.com');
    } else {
      console.log('studio@demo.com already has admin role');
    }

    // Delete invitation account for studio if any
    const { error: delErr } = await supabase
      .from('invitation_accounts')
      .delete()
      .eq('user_id', studioProfile.id);

    if (delErr) console.error('Error deleting studio invitation account:', delErr.message);
    else console.log('Cleaned up any invitation account for studio');
  }

  console.log('\n=== Done ===');
}

run().catch(console.error);
