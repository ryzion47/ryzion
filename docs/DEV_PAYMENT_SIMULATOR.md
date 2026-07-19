# Ryzion Event OS — Development Payment Simulator

The Development Payment Simulator is an internal developer utility designed to test the complete B2C Client paid experience in local and staging environments without initiating real Razorpay payment gateways or modifying raw SQL values.

It emulates payment verification, plan activation, ledger updates, and feature unlocks by running the same state transformations that production callback handlers execute.

---

## 1. How to Activate a Plan

To activate the Website Publish Plan (₹499 - Standard Plan) or the Premium Plan (₹899) for any demo or client email, run:

### Standard Website Publish Plan (₹499)

```bash
npm run dev:activate-plan -- --email couple@demo.com --plan publish
```

_Note: You can also specify `--plan standard`._

### Premium Website Publish Plan (₹899)

```bash
npm run dev:activate-plan -- --email couple@demo.com --plan premium
```

### Script Execution Flow

1. Resolves the user's UUID from the `profiles` table by email.
2. Checks for or initializes a default draft `invitation_accounts` row for the user.
3. Inserts a paid simulation transaction record directly into the `invitation_orders` table with simulated order/payment identifiers.
4. Activates the selected plan on the user's `invitation_accounts` record (setting `payment_status` to `paid` and unlocking publication).

---

## 2. How to Deactivate / Reset a Plan

To revert any demo account back to a free/unpaid draft status to re-test the upgrade and payment checkout journey:

```bash
npm run dev:activate-plan -- --email couple@demo.com --reset
```

_Note: You can also use the `--deactivate` flag._

### Revert Execution Flow

1. Resets `invitation_accounts.payment_status` back to `pending`.
2. Resets `invitation_accounts.selected_plan` to `null`.
3. Resets `invitation_accounts.status` to `draft` and `published_at` to `null`.
4. Deletes all associated simulated transaction rows in the `invitation_orders` table for the account.
