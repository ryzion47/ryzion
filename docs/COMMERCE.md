# Commerce & Billing Architecture

## Overview

The Commerce engine cleanly separates recurring Subscriptions from one-off Purchases and add-on grants.

## Subscriptions Catalog

- **FREE**: ₹0/mo
- **STARTER**: ₹1,499/mo
- **PROFESSIONAL**: ₹3,499/mo
- **BUSINESS**: ₹7,999/mo
- **ENTERPRISE**: ₹14,999/mo

Platform Administration can:

- Upgrade / Downgrade Plan
- Pause / Resume Subscription
- Cancel / Renew Subscription
- Expire / Extend Plan Validity (7, 15, 30, 90 days, or Custom)
- Grant Free Trial

## Purchases Catalog

- Publish Invitation (₹499)
- Premium Invitation (₹899)
- Client Portal (₹1,499)
- Extra Storage (₹999)
- AI Credits (₹499)
- WhatsApp Credits (₹299)
- SMS Credits (₹199)
- Extra Edit Packs (₹399)

Every manual purchase grant executes through `adminGrantPurchase`:

1. Generates unique Invoice ID (`INV-XXXXXX-XXX`).
2. Creates `purchases` record with mandatory Payment Method, Reference Number, and Reason.
3. Appends transaction to `billing_ledgers`.
4. Emits `audit_events` security log.
5. Dispatches user `notifications`.
