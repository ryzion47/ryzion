# ENVIRONMENT_VARIABLES

Copy from `.env.example`. Set every key in Vercel → Project → Environment Variables for **Development, Preview, Production**.

## Client-visible (safe in browser)

| Key                                                        | Purpose                                    |
| ---------------------------------------------------------- | ------------------------------------------ |
| `VITE_APP_ENV`                                             | `development` \| `staging` \| `production` |
| `VITE_SUPABASE_URL`                                        | Supabase URL                               |
| `VITE_SUPABASE_ANON_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY` | Public Supabase key                        |
| `VITE_STORAGE_BUCKET`                                      | Bucket label (default `ryzion-media`)      |
| `NEXT_PUBLIC_APP_URL`                                      | Canonical app URL                          |

## Server-only (never prefix with VITE_)

| Key                         | Purpose                                             |
| --------------------------- | --------------------------------------------------- |
| `SUPABASE_URL`              | Server-side Supabase URL                            |
| `SUPABASE_PUBLISHABLE_KEY`  | Server publishable                                  |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin ops — never ship to client                    |
| `SUPABASE_DB_URL`           | Direct DB URL (migrations)                          |
| `STORAGE_PROVIDER`          | `supabase` \| `b2`                                  |
| `BACKBLAZE_BUCKET`          | e.g. `ryzion-dev`                                   |
| `BACKBLAZE_ENDPOINT`        | S3-compatible URL                                   |
| `BACKBLAZE_REGION`          | e.g. `us-west-004`                                  |
| `BACKBLAZE_KEY_ID`          | App key ID                                          |
| `BACKBLAZE_APPLICATION_KEY` | App key secret                                      |
| `OPENROUTER_API_KEY`        | OpenRouter AI gateway                               |
| `RAZORPAY_KEY_ID`           | Razorpay (`rzp_test_*` dev, `rzp_live_*` prod only) |
| `RAZORPAY_KEY_SECRET`       | Razorpay                                            |
| `RAZORPAY_WEBHOOK_SECRET`   | HMAC verify                                         |
| `DEV_SUPER_ADMIN_EMAIL`     | Bootstrap super admin                               |
| `DEV_SUPER_ADMIN_PASSWORD`  | Bootstrap super admin                               |

## Per-environment matrix

| Env               | `VITE_APP_ENV` | Razorpay     | B2 bucket     |
| ----------------- | -------------- | ------------ | ------------- |
| Development       | `development`  | `rzp_test_*` | `ryzion-dev`  |
| Preview / Staging | `staging`      | `rzp_test_*` | `ryzion-test` |
| Production        | `production`   | `rzp_live_*` | `ryzion-prod` |

## Rules

- **Never** hardcode a URL, endpoint, or bucket in code — read from env.
- Publishable keys OK in code; service role / B2 app key never.
- Rotate `OPENROUTER_API_KEY` via provider settings.
