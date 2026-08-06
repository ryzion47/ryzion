# Testing Razorpay Payments in Real-Time with Docker & Local Tunnels

This guide covers how to set up Docker for the Ryzion Event OS and test the end-to-end Razorpay payment lifecycle (including real-time webhooks) in a local containerized environment.

---

## 1. Prerequisites & Environment Setup

Before starting Docker, ensure you have your local `.env` configured with the correct credentials.

1. Copy `.env.example` to `.env` (if not already done):
   ```bash
   cp .env.example .env
   ```
2. Populate the required **Supabase** credentials:
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL` (for backend connections)

3. Obtain **Razorpay Test Keys** from your [Razorpay Dashboard](https://dashboard.razorpay.com/):
   - Toggle to **Test Mode** (usually a switch in the bottom left or top header).
   - Go to **Account & Settings** -> **API Keys** -> **Generate Key**.
   - Copy the Key ID and Key Secret.
   - Add them to `.env`:
     ```env
     RAZORPAY_KEY_ID=rzp_test_xxxxxx
     RAZORPAY_KEY_SECRET=yyyyyyyyyyyyyy
     ```

4. Define a custom **Webhook Secret** (this is a secret token of your choice used to sign and verify webhook payloads):
   - Add it to `.env`:
     ```env
     RAZORPAY_WEBHOOK_SECRET=my_secure_webhook_secret_123
     ```

---

## 2. Running Ryzion in Docker

The workspace includes a multi-stage `Dockerfile` and a `docker-compose.yml` pre-configured to run the application in development mode with live code reloading.

### Running in Development Mode (Recommended for testing)

To spin up the containerized development server:

```bash
docker-compose up --build
```

The application starts on port `8080`. You can access it at `http://localhost:8080`.

### Running in Production/Preview Mode

If you wish to test with the production-built bundle:

1. Modify `docker-compose.yml` to target the `production` stage:
   ```yaml
   build:
     context: .
     target: production
   ```
2. Rebuild and run:
   ```bash
   docker-compose up --build
   ```

---

## 3. Creating a Local Tunnel for Real-Time Webhooks

Razorpay needs to send payment status notifications (webhooks) to your application. Since your Docker container runs locally at `localhost:8080`, Razorpay's servers cannot reach it directly. You must expose it via a public URL using a tunneling tool.

### Option A: Using Ngrok (Quickest)

1. If you don't have Ngrok, install it via Homebrew:
   ```bash
   brew install ngrok/ngrok/ngrok
   ```
2. Run ngrok to tunnel traffic to your Docker container:
   ```bash
   ngrok http 8080
   ```
3. Copy the secure forwarding URL (e.g., `https://xxxx-xx-xx-xx.ngrok-free.app`).

### Option B: Using Cloudflared (Alternative)

1. Install Cloudflared:
   ```bash
   brew install cloudflare/cloudflare/cloudflared
   ```
2. Start a quick tunnel:
   ```bash
   cloudflared tunnel --url http://localhost:8080
   ```
3. Copy the generated `.trycloudflare.com` URL.

---

## 4. Configuring the Webhook in Razorpay Dashboard

Now, instruct Razorpay to send webhook events to your secure tunnel URL:

1. In the Razorpay Dashboard (ensure you are still in **Test Mode**), go to **Account & Settings** -> **Webhooks**.
2. Click **Add New Webhook**.
3. Fill in the form:
   - **Webhook URL**: `https://<YOUR_TUNNEL_SUBDOMAIN>/api/public/webhooks/razorpay` (e.g. `https://xxxx-xx-xx-xx.ngrok-free.app/api/public/webhooks/razorpay`)
   - **Secret**: Enter the exact value of `RAZORPAY_WEBHOOK_SECRET` defined in your `.env` file (e.g. `my_secure_webhook_secret_123`).
   - **Alert Email**: Enter your email address.
   - **Active Events**: Select the following:
     - `order.paid`
     - `payment.captured`
     - `payment.failed`
4. Click **Create Webhook**.

---

## 5. End-to-End Real-Time Testing Flow

With Docker running and the tunnel + webhook configured, you are ready to test:

1. Open your browser and navigate to `http://localhost:8080` (or use the tunnel URL).
2. Register/Login using a test account email (e.g., `couple@demo.com`).
3. Fill in your Wedding Website/Invitation details and navigate to the **Publish** tab.
4. Click the checkout/upgrade button for a premium plan.
5. The Razorpay checkout modal should open.
6. **Simulating Payment Success**:
   - Choose **Card** payment.
   - Use one of Razorpay's test card numbers (e.g., `4111 1111 1111 1111`, expiry `12/30`, CVV `123`, Name `Test User`).
   - Complete OTP verification with any random digits (Razorpay's simulator will show a success button).
7. **What happens under the hood**:
   - Once payment succeeds, Razorpay's server fires a webhook event `order.paid` / `payment.captured`.
   - The event hits your tunnel endpoint and is forwarded to `http://localhost:8080/api/public/webhooks/razorpay`.
   - The server validates the HMAC signature using `RAZORPAY_WEBHOOK_SECRET` from `.env`.
   - The server marks the order as `paid`, sets the user's invitation account status to `published`, and commits the transaction details to Supabase.
8. **Verification**:
   - Check the Docker terminal output to verify the webhook request logs.
   - Observe the web application ui: the status should transition to "published" and the preview website should now be unlocked.
   - Check your Supabase database `invitation_orders` table to verify the new payment record, and the `audit_events` table for a `payment_succeeded` entry.
