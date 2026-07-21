# Publish Flow — Ryzion

## Overview

The publish flow controls how a B2C client's wedding website transitions from a free draft to a paid, publicly accessible page.

## User Journey

```
Create Invitation Account
    ↓
Choose Template (free, unlimited switching)
    ↓
Customize Website in Builder (free)
    ↓
Configure Website Identity (Website Name + Public URL slug)
    ↓
Preview Website (with "DRAFT PREVIEW" watermark)
    ↓
Purchase Plan (₹499 Standard / ₹899 Premium)
    ↓
Publish Website (watermark removed, public URL activated)
```

## Free vs Paid Features

| Feature              | Free (Draft)     | Paid (Published) |
| -------------------- | ---------------- | ---------------- |
| Edit website content | ✅               | ✅               |
| Switch templates     | ✅               | ✅               |
| Configure URL slug   | ✅               | ✅               |
| Preview website      | ✅ (watermarked) | ✅ (clean)       |
| Public URL access    | ❌               | ✅               |
| RSVP collection      | ❌               | ✅               |
| Remove watermark     | ❌               | ✅               |

## Slug Status Lifecycle

```
draft      →  User creates/edits slug freely
reserved   →  Payment completed, slug locked
published  →  Website is live at the public URL
```

## Database Columns

| Column             | Type          | Description                               |
| ------------------ | ------------- | ----------------------------------------- |
| `public_slug`      | TEXT (unique) | Human-friendly URL slug                   |
| `website_name`     | TEXT          | Display name for the website              |
| `slug_reserved_at` | TIMESTAMPTZ   | When the slug was reserved/saved          |
| `slug_status`      | TEXT          | `'draft'`, `'reserved'`, or `'published'` |

## Payment Integration

Currently uses Razorpay Checkout. For development testing, use:

```bash
npm run dev:activate-plan -- --email couple@demo.com --plan publish
```

See [DEV_PAYMENT_SIMULATOR.md](./DEV_PAYMENT_SIMULATOR.md) for full instructions.
