# Ryzion — Backblaze B2, Cloudflare CDN & Razorpay Payment Setup Guide

This guide details the complete architecture, setup process, and configuration required for:
1. **Backblaze B2 Storage** (S3-compatible bucket for direct client uploads via short-TTL presigned URLs).
2. **Cloudflare CDN** (Edge delivery with zero egress fees via Cloudflare + Backblaze Bandwidth Alliance).
3. **Razorpay Payment Gateway** (Online payments, client milestone tracking, invoice payments, and webhooks).

---

## 1. Backblaze B2 Storage Setup

Backblaze B2 acts as the primary object store for user-uploaded assets (galleries, client photos, contract PDFs, avatars, and proposals).

### Step 1.1: Create a B2 Bucket
1. Log in to [Backblaze B2 Console](https://www.backblaze.com/b2/cloud-storage.html).
2. Go to **Buckets** -> **Create a Bucket**.
3. Name your bucket (e.g., `ryzion-media-prod`).
4. Set **Files in Bucket are**: `Public` (since signed URLs or Cloudflare CDN handles access rules).
5. Leave Encryption as **Default (SSE-B2)**.
6. Note down your bucket **Endpoint** (e.g., `s3.us-west-004.backblazeb2.com`) and **Region** (`us-west-004`).

### Step 1.2: Generate Application Keys
1. Go to **Application Keys** -> **Add a New Application Key**.
2. Key Name: `ryzion-app-key`.
3. Allow Access to Bucket(s): Select your bucket (`ryzion-media-prod`).
4. Type of Access: `Read and Write`.
5. Copy the generated **keyID** and **applicationKey** (Secret).

### Step 1.3: Set CORS Rules on Bucket
Run the following CORS configuration (or set via B2 CLI) so browsers can directly `PUT` files using presigned URLs:

```json
[
  {
    "corsRuleName": "AllowBrowserDirectUploads",
    "allowedOrigins": [
      "https://yourdomain.com",
      "http://localhost:3000",
      "http://localhost:8080"
    ],
    "allowedOperations": [
      "s3_get",
      "s3_put",
      "s3_delete",
      "s3_head"
    ],
    "allowedHeaders": [
      "*"
    ],
    "exposeHeaders": [
      "ETag"
    ],
    "maxAgeSeconds": 3600
  }
]
```

---

## 2. Cloudflare CDN Setup (Zero-Egress Downloads)

By placing Cloudflare CDN in front of Backblaze B2, all file downloads benefit from Cloudflare's global edge caching, faster delivery, and **$0 bandwidth egress fees** via the Cloudflare-Backblaze Bandwidth Alliance.

### Step 2.1: Add a CNAME Record in Cloudflare
1. Log in to your [Cloudflare Dashboard](https://dash.cloudflare.com).
2. Select your domain (e.g., `yourdomain.com`).
3. Go to **DNS** -> **Records** -> **Add Record**.
   - **Type**: `CNAME`
   - **Name**: `cdn` (Creates sub-domain `cdn.yourdomain.com`)
   - **Target**: `f004.backblazeb2.com` (Use your Backblaze download domain host for your region)
   - **Proxy Status**: `Proxied (Orange Cloud)`

### Step 2.2: Configure Cloudflare Transform / Rewrite Rules (Optional)
If your bucket requires bucket path rewriting (e.g. mapping `cdn.yourdomain.com/<file>` to `f004.backblazeb2.com/file/ryzion-media-prod/<file>`):
1. In Cloudflare, go to **Rules** -> **Transform Rules** -> **URL Rewrite**.
2. Create a rule:
   - **Rule Name**: `Rewrite B2 Bucket Path`
   - **When incoming requests match**: `Hostname equals cdn.yourdomain.com`
   - **Path Rewrite**: Dynamic -> `concat("/file/ryzion-media-prod", http.request.uri.path)`

### Step 2.3: Set Caching & SSL Rules
1. **SSL/TLS**: Set mode to **Full** or **Full (strict)**.
2. **Caching**: Set Browser Cache TTL to 4 hours or higher for static media assets.

---

## 3. Razorpay Payment Gateway Setup

Razorpay processes invoice payments, subscription orders, and project milestone payments.

### Step 3.1: Get API Keys
1. Log in to [Razorpay Dashboard](https://dashboard.razorpay.com).
2. For testing: Use **Test Mode**. For live production: Use **Live Mode**.
3. Go to **Account & Settings** -> **API Keys** -> **Generate Key**.
4. Save `RAZORPAY_KEY_ID` (starts with `rzp_test_` or `rzp_live_`) and `RAZORPAY_KEY_SECRET`.

### Step 3.2: Configure Webhooks
1. In Razorpay Dashboard, go to **Account & Settings** -> **Webhooks** -> **Add New Webhook**.
2. **Webhook URL**: `https://yourdomain.com/api/public/webhooks/razorpay`
3. **Secret**: Enter a secure random string (e.g., `rzp_wh_sec_987654321`).
4. **Active Events**: Select:
   - `order.paid`
   - `payment.captured`
   - `payment.failed`

---

## 4. Environment Variables (`.env`)

Add the following environment variables to your `.env` file (or host environment manager like Vercel / Cloudflare Workers):

```env
# ── Storage Configuration ──
STORAGE_PROVIDER="b2"
STORAGE_BUCKET="ryzion-media-prod"
BACKBLAZE_BUCKET="ryzion-media-prod"
BACKBLAZE_ENDPOINT="https://s3.us-west-004.backblazeb2.com"
BACKBLAZE_REGION="us-west-004"
BACKBLAZE_KEY_ID="your_b2_key_id"
BACKBLAZE_APPLICATION_KEY="your_b2_application_key"

# ── Cloudflare CDN (Edge Delivery) ──
CLOUDFLARE_CDN_URL="https://cdn.yourdomain.com"

# ── Razorpay Gateway ──
RAZORPAY_KEY_ID="rzp_test_xxxxxxxxxxxxxx"
RAZORPAY_KEY_SECRET="yyyyyyyyyyyyyyyyyyyyyyyy"
RAZORPAY_WEBHOOK_SECRET="rzp_wh_sec_987654321"

# ── App Environment ──
VITE_APP_ENV="development" # Set to "production" in production
```

---

## 5. Architectural & Code Flow

### Storage & CDN Flow (`src/storage/` & `src/lib/storage.functions.ts`)
1. **Client Upload**:
   - Frontend calls `requestUploadUrl({ module: 'gallery', filename: 'photo.jpg', contentType: 'image/jpeg' })`.
   - Server checks rate limit and org storage quota.
   - `BackblazeStorageProvider` (`src/storage/backblaze.provider.ts`) uses `aws4fetch` to sign a 15-minute `PUT` presigned URL directly to B2.
   - Frontend uploads file directly to B2 via HTTP `PUT`.
   - Frontend calls `finalizeUpload({ assetId })` to verify checksum, file size, and register asset metadata in Supabase.
2. **Client Asset Delivery**:
   - `issueSignedUrl` or `getAlbumPhotos` uses `BackblazeStorageProvider.signGet()`.
   - If `CLOUDFLARE_CDN_URL` is set, the asset URL is generated through Cloudflare (`https://cdn.yourdomain.com/<key>?X-Amz-Expires=900...`), serving cached edge content to end users.

### Payment Flow (`src/lib/invitation.functions.ts` & `webhooks.razorpay.ts`)
1. Client initiates checkout.
2. Server function creates Razorpay order (`/v1/orders`) and returns `razorpayOrderId` and `keyId`.
3. Client opens Razorpay Modal SDK and completes payment.
4. Razorpay sends HMAC-signed webhook to `/api/public/webhooks/razorpay`.
5. Webhook verifies signature (`RAZORPAY_WEBHOOK_SECRET`), updates order status to `paid`, publishes invitation/milestone, and logs an audit event.

---

## 6. Local Testing Instructions

1. Run the app locally:
   ```bash
   npm run dev
   ```
2. Run Playwright E2E tests to verify payment modal & storage functions:
   ```bash
   npx playwright test
   ```
3. Test Razorpay webhooks locally using `ngrok` or cURL:
   ```bash
   curl -X POST http://localhost:8080/api/public/webhooks/razorpay \
     -H "Content-Type: application/json" \
     -H "x-razorpay-signature: <valid-hmac-sha256-signature>" \
     -d '{"event":"order.paid","payload":{"payment":{"entity":{"order_id":"order_123","id":"pay_123"}}}}'
   ```
