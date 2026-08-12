# Ryzion Product Pricing & Promotion Specification (V3)

This document serves as the official specification and single source of truth for Ryzion's pricing architecture, plans, dynamic promotions, and billing mechanics.

---

## 1. Business Philosophy & Strategy

Ryzion is an **Event Business Operating System** designed to centralize and automate workflows for creative professionals, hosts, and event planners. Our architecture supports:

- **Wedding Planners** & **Event Planners**
- **Photography Studios** & **Videographers**
- **Decorators** & **Creative Agencies**
- **Freelancers** & **Corporate Event Companies**

Our billing models are split cleanly between **One-Time Event Licenses** (ideal for individuals/couples hosting single milestones) and **SaaS Subscriptions** (ideal for businesses running ongoing operations).

---

## 2. Customer Segments & Plan Structure

### Personal (One-Time Event Licenses)

For individuals, couples, or organizers launching a single event website. No recurring monthly subscriptions.

| Plan        | Original Price | Founding Member Launch Price | Billing  | Core Inclusions                                                                                                                                                                  | Storage |
| :---------- | :------------- | :--------------------------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------ |
| **Starter** | ₹499           | **₹399**                     | One-Time | 1 Event Invitation Website, Single Invitation Website (Bride OR Groom), Basic Theme Preset, Digital RSVP Collection.                                                             | None    |
| **Premium** | ₹899           | **₹699**                     | One-Time | Everything in Starter + Premium Themes, Separate Bride Website, Separate Groom Website, Separate URLs (bride.yourdomain, groom.yourdomain), Unlimited Editing, Priority Support. | None    |

---

### Business (SaaS Workspace Subscriptions)

For creative agencies, planners, and studios managing multi-project workspaces, team members, and CRM flows. Every business workspace starts on a **14-day FREE trial** (no card required); there is no permanently free business plan.

| Plan                   | Original Price | Founding Member Launch Price | Target Audience             | Core Limits                                                 | Inclusions                                                                                                                                                                      |
| :--------------------- | :------------- | :--------------------------- | :-------------------------- | :---------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **FREE (trial)**       | ₹0             | **₹0 for 14 days**           | Evaluating the product      | 1 Org, 1 seat, 1 client, 1 event, 5 GB storage              | Full workspace for 14 days. When the trial ends the workspace is locked (no read or write) until a plan is purchased.                                                           |
| **Creator**            | ₹599/mo        | **₹499/mo**                  | Freelancers & Solo Planners | 1 Org, 3 seats, 100 clients, 25 events                      | Calendar, Task Management, Invoice Management, Email Support. Storage is BYO/Add-on.                                                                                            |
| **Studio** _(Popular)_ | ₹1,299/mo      | **₹999/mo**                  | Growing studios & teams     | 1 Org, 10 seats, Unlimited clients, Unlimited events        | Everything in Creator + CRM, Website Builder, Digital Invitations, Guest Management, Gallery Delivery, Client Portal, Staff Portal, AI Assistant, Team Roles, Priority Support. |
| **Growth**             | ₹2,499/mo      | **₹1,999/mo**                | Scaling agencies            | 1 Org, 30 seats, Unlimited clients, Unlimited events        | Everything in Studio + Payroll, Attendance, HR Management, Leave Management, Employee Documents, Workflow Automation, API Access, Webhooks, WhatsApp & SMS integrations.        |
| **Enterprise**         | Custom         | **Contact Sales**            | Large agencies & networks   | Unlimited Orgs, Unlimited seats, Unlimited clients & events | Everything in Growth + White Label, SSO, Dedicated Infrastructure, Dedicated Account Manager, Premium Support, Custom Integrations.                                             |

---

### Special Annual Billing Launch Rules

- **Standard Annual Discount**: 20% discount on standard business plans.
- **Founding Member Launch Annual Discount**: **25% discount** on annual subscriptions when launched under the Founding Member campaign.
- **Price Lock Benefit**: All founding member purchases are locked for **12 months** on active plans.

---

## 3. Decoupled Storage Pricing

Storage is completely independent and purchased separately. Est. Monthly Rate:

- **100 GB**: ₹199 / month
- **250 GB**: ₹399 / month
- **500 GB**: ₹799 / month
- **1 TB**: ₹1,500 / month
- **2 TB**: ₹2,800 / month
- **5 TB**: Contact Sales

---

## 4. Workspace Add-ons & Usage Costs

| Add-on Item               | Pricing        | Billing Type |
| :------------------------ | :------------- | :----------- |
| **Extra Team Member**     | ₹99 / month    | Subscription |
| **5 Users Pack**          | ₹399 / month   | Subscription |
| **10 Users Pack**         | ₹699 / month   | Subscription |
| **Custom Domain Setup**   | ₹499 / year    | Annual       |
| **White Labeling Option** | ₹2,999 / month | Subscription |

---

## 5. FREE Trial Enforcement (`src/lib/subscription.server.ts`)

The trial is enforced server-side only. A client-side gate is not a gate — QA-001 was exactly
that, and could be bypassed by calling the server function directly.

### Where the caps live

`subscription_limits` is the single source of truth for plan caps, seeded by
`20260807010000_free_trial_plan.sql`:

| plan_code | orgs | team members | clients | events | storage |
| :-------- | :--- | :----------- | :------ | :----- | :------ |
| `FREE`    | 1    | 1            | 1       | 1      | 5 GB    |

**A plan with no row is unlimited.** Only `FREE` is seeded today, so CREATOR, STUDIO, GROWTH and
ENTERPRISE behave exactly as they did before this table was read by anything.

### Where expiry lives

`organizations.trial_ends_at` (TIMESTAMPTZ, nullable). **NULL means "no trial, never expires"** —
every organization created before the trial existed has NULL and is grandfathered permanently.
Only a FREE signup gets a timestamp. `updateSubscriptionPlan` clears it on payment.

### How it bites

`assertSubscriptionActive()` is wired into the shared `requireSupabaseAuth` middleware, so gating
is **default-deny**: a newly added server function is locked for expired trials unless someone
deliberately puts it on `requireSupabaseAuthAllowExpired`. Opting each gated function in instead
would mean the one function nobody remembered to annotate is the hole.

Only these five bypass the lock, and each exists so a locked user can _stop_ being locked:
`getTrialStatus`, `getSubscriptionDetails`, `createSubscriptionUpgradeOrder`,
`updateSubscriptionPlan`, `getOnboardingStatus`. `src/tests/subscription.wiring.test.ts` fails if
that list grows.

`assertWithinLimit()` is called immediately before each insert (org, team member, client, event).
Storage is capped through `permissions.maxStorageMb` in `storage.functions.ts`.

Exempt by design: superadmins (so they can reach a locked tenant to unlock it) and invitation
orgs (pay-to-publish, never subscription-gated).

Both gates **fail open** on infrastructure errors and closed only on a definite answer. Locking a
paying studio out of its own data because one count query timed out is the worse failure.

---

## 6. Centralized Promotion Engine (`src/lib/promotion.ts`)

To avoid hardcoded prices across the frontend and backend checkout flows, Ryzion resolves calculations via the `resolvePromotion` service.

### Database Schema

#### `promotions` table

```sql
CREATE TABLE public.promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL, -- e.g. 'founder_member', 'coupon', 'regional'
    status TEXT NOT NULL DEFAULT 'active',
    applies_to TEXT[] NOT NULL,
    pricing_scope TEXT[] NOT NULL,
    discount_type TEXT NOT NULL, -- 'flat', 'percentage', 'custom_price'
    discount_value NUMERIC NOT NULL DEFAULT 0,
    custom_price JSONB, -- maps plan key to custom price
    founder_limit INTEGER,
    current_claims INTEGER DEFAULT 0,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    annual_discount NUMERIC,
    allow_price_lock BOOLEAN NOT NULL DEFAULT TRUE,
    price_lock_months INTEGER,
    show_banner BOOLEAN NOT NULL DEFAULT FALSE,
    show_countdown BOOLEAN NOT NULL DEFAULT FALSE,
    show_badge BOOLEAN NOT NULL DEFAULT FALSE,
    priority INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);
```

#### Alterations on `subscriptions` table

To enforce billing consistency and price-locks, active subscription records store:

- `promotion_id` (UUID references promotions)
- `original_price` (Numeric)
- `discount` (Numeric)
- `final_price` (Numeric)
- `founder_status` (Boolean)
- `subscription_date` (Timestamptz)
- `price_lock_expiry` (Timestamptz)
