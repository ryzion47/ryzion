# Offline & Manual Payments Architecture

## Overview

Platform Administration supports granting manual and offline purchases without raw database manipulation, executing through production billing services.

## Supported Payment Methods

- Razorpay
- Stripe
- Cash
- UPI
- PhonePe
- Google Pay
- Bank Transfer
- Cheque
- Corporate Invoice
- Manual

## Mandatory Requirements for Every Grant

1. **Reason Required**: Text justification for audit trails.
2. **Payment Method Required**: Selected from supported offline/online list.
3. **Reference Number Required**: Transaction ID, Cheque Number, or Receipt Reference.

## Workflow Execution (`adminGrantPurchase`)

```
Platform Administration
       ↓
Select Customer -> Click Grant Purchase
       ↓
Input Item, Method, Ref #, Reason
       ↓
Production Billing Service
       ↓
Invoice Generation (INV-XXXXXX-XXX)
       ↓
Billing Ledger Record
       ↓
Purchase History Record
       ↓
Audit Event Log
       ↓
User Notification Trigger
```

Direct database updates are strictly prohibited. All grants must follow this service workflow.
