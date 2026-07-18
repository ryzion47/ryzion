# OAuth Configuration & Guidelines

Ryzion integrates third-party OAuth providers natively via Supabase Auth. Currently, Google OAuth is active for both login and signup.

## Google Sign-In Setup

1. **Google Cloud Console**:
   - Create a project.
   - Set up the OAuth consent screen (External, add Scopes like email and profile).
   - Create an OAuth 2.0 Client ID (Web Application type).
   - Add Authorized redirect URIs:
     - `https://wjgkbnbofipzkprcooyu.supabase.co/auth/v1/callback` (production Supabase callback URL)

2. **Supabase Dashboard**:
   - Go to Authentication -> Providers -> Google.
   - Enable the Google provider.
   - Enter your Client ID and Client Secret from Google Cloud Console.
   - Click Save.

## Identity Linking & Merging

When a user signs in with Google, if an email-based account with the same email already exists, Supabase automatically links the Google identity to the existing account. This prevents duplicate user accounts and ensures consistent profiles.
