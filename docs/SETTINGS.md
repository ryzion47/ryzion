# Platform Settings Architecture

## Overview

Settings manages global application parameters, third-party integration statuses, payment gateway API keys, and environment environment configurations.

## Settings Categories

- **Branding**: Platform name, logo URLs, theme token defaults.
- **Email**: SMTP server status, sender email address, transactional templates.
- **SMS**: Twilio / SMS provider status and message logs.
- **Payments**: Razorpay & Stripe API keys, webhook secret verification.
- **Storage**: Backblaze B2 bucket name, key ID, and secret key status.
- **Cloud Providers**: Vercel & Cloudflare deployment settings.
- **Authentication**: Google OAuth client ID and OTP phone login provider state.
- **Environment**: Audit of active environment variables.
