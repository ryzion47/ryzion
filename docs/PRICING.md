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

For creative agencies, planners, and studios managing multi-project workspaces, team members, and CRM flows. There is no Free Business Plan.

| Plan                   | Original Price | Founding Member Launch Price | Target Audience             | Core Limits                                                 | Inclusions                                                                                                                                                                      |
| :--------------------- | :------------- | :--------------------------- | :-------------------------- | :---------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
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

## 5. Centralized Promotion Engine (`src/lib/promotion.ts`)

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
