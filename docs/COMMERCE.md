# Commerce & Billing Architecture (Pricing Model V3)

## Overview

The Commerce engine cleanly separates recurring Subscriptions from one-off Purchases and add-on grants, integrating with a centralized Promotion Engine.

## Subscriptions Catalog (Monthly Rates)

| Plan           | Original Price | Founding Member Price | Limits                                                                                   |
| :------------- | :------------- | :-------------------- | :--------------------------------------------------------------------------------------- |
| **CREATOR**    | ₹599/mo        | **₹499/mo**           | 1 Org, 3 seats, 100 Clients, 25 Events                                                   |
| **STUDIO**     | ₹1,299/mo      | **₹999/mo**           | 1 Org, 10 seats, Unlimited Clients/Events, CRM, Builder, Galleries, Portals              |
| **GROWTH**     | ₹2,499/mo      | **₹1,999/mo**         | 1 Org, 30 seats, Unlimited Clients/Events, Payroll, HR, Leave, Automations, Integrations |
| **ENTERPRISE** | Custom         | **Contact Sales**     | Unlimited Orgs, Unlimited seats, Unlimited Clients/Events                                |

_Note: Storage is decoupled and not included in business subscriptions._

## Storage Catalog (Billed Monthly)

- **100 GB**: ₹199/mo
- **250 GB**: ₹399/mo
- **500 GB**: ₹799/mo
- **1 TB**: ₹1,500/mo
- **2 TB**: ₹2,800/mo
- **5 TB**: Contact Sales

## One-Time Purchases & Add-on Catalog

- **Starter Website Grant**: ₹399 Founder Launch (Original ₹499)
- **Premium Website Grant**: ₹699 Founder Launch (Original ₹899)
- **Extra Team Member**: ₹99/mo
- **5 Users Pack**: ₹399/mo
- **10 Users Pack**: ₹699/mo
- **Custom Domain Setup**: ₹499/year
- **White Labeling**: ₹2,999/mo

## Billing Ledger & Audit Logging

Every manual purchase grant executes through `adminGrantPurchase`:

1. Generates unique Invoice ID (`INV-XXXXXX-XXX`).
2. Invokes Promotion Engine (`resolvePromotion`) to compute discounted rates.
3. Creates `purchases` record with Payment Method, Reference Number, and Reason.
4. Appends transaction to `billing_ledgers`.
5. Stores promotion metadata on `subscriptions` record (Promotion ID, Original Price, Discount, Final Price, Founder Status, Price Lock Expiry).
6. Emits `audit_events` security log.
7. Dispatches user `notifications`.
