# Phone OTP Login

Ryzion offers secure, passwordless authentication using SMS OTP (One-Time Password) codes.

## Integration & Setup

1. **SMS Provider**:
   - In Supabase -> Authentication -> Providers -> Phone.
   - Enable phone provider.
   - Configure Twilio or other SMS provider with your Account SID, Auth Token, and Message Service SID.

2. **Frontend Cooldown & Safety**:
   - Phone sign-in has a client-side 60-second cooldown timer for resending OTPs to prevent spamming.
   - Up to 5 verification attempts are allowed per session before locking request inputs to defend against brute-force guessing.
   - OTP codes expire after 10 minutes (configured in Supabase Auth parameters).
