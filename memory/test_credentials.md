# Ryzion Event OS — Test Credentials

All test users share password: **`Ryzion@Test123!`**

| Email                          | Role       | Plan     | Paid | Purpose                                       |
| ------------------------------ | ---------- | -------- | ---- | --------------------------------------------- |
| superadmin-test@ryzion.dev     | superadmin | —        | —    | Platform superadmin (bypasses all locks)      |
| free-test@ryzion.dev           | admin      | FREE     | no   | Fresh 15-day trial (FREE plan)                |
| creator-test@ryzion.dev        | admin      | CREATOR  | yes  | Paid Creator (should see CRM/Builder LOCK)    |
| studio-test@ryzion.dev         | admin      | STUDIO   | yes  | Paid Studio (all features unlocked)           |

## Supabase Project
- URL: https://bdjulmenjmdsngmqnwnn.supabase.co
- Project ID: bdjulmenjmdsngmqnwnn

## Razorpay (Test Mode)
- Key ID: rzp_test_TLktRDYKFuXU4X
- Test cards: 4111 1111 1111 1111 (any CVV/expiry)
- UPI test id: `success@razorpay`

## Section 7 Verification Matrix
1. **Permissions Lock** — `creator-test@ryzion.dev` → navigate `/app/crm`, `/app/builder`, `/app/gallery`, `/app/team` should show blurred lock overlay with "Upgrade Subscription" button linking to `/app/settings?tab=billing`.
2. **Settings Checkout** — same user on `/app/settings?tab=billing`: clicking "Upgrade to Studio" should open Razorpay modal. Plan should NOT change unless checkout completes with valid signature.
3. **Signup Flow** — new signup at `/signup?plan=STUDIO` completes payment → user is redirected to `/app` (dashboard), skipping `/welcome`. DB must have `profiles.onboarded_at` populated immediately.

## Re-seed users
```
node /app/src/scripts/seed-test-users.js
```
