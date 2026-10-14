# Ryzion Business Model and Pricing Strategy

Ryzion operates on a hybrid monetization model combining one-time licenses for transactional events with recurring software-as-a-service (SaaS) subscriptions for professional planners and creative studios.

---

## 1. Hybrid Product Architecture

### One-Time Licenses (Personal Tiers)

Designed for one-off milestone hosts (e.g. couples building a wedding site, families launching a graduation hub).

- **Starter (₹499 / Launch Promo: ₹399)**: Single-event invitation site.
- **Premium (₹899 / Launch Promo: ₹699)**: Multi-site/Separate urls, premium themes.
- _Conversion Strategy_: Capture initial transactional revenue, then retarget creative partners (photographers/planners) who handle the setup, converting them into recurring SaaS partners.

### SaaS Subscriptions (Business Tiers)

Designed for planners, decorator studios, creative agencies, and videography collectives. There is no permanently free tier. Every workspace starts on a 14-day FREE trial (no card required), then transitions to a paid plan:

- **FREE trial (₹0, 14 days)**: 1 org, 1 seat, 1 client, 1 event, 5 GB. Full workspace while it
  runs. When it ends the workspace is locked — read and write — until a plan is bought. The only
  routes that keep answering are the ones needed to pay. See
  [PRICING.md](PRICING.md) for how this is enforced.
- **Creator (₹599/mo / Launch Promo: ₹499/mo)**: Freelancers, solo operators.
- **Studio (₹1,299/mo / Launch Promo: ₹999/mo)**: Mid-size firms (includes Client Portal, Galleries, CRM).
- **Growth (₹2,499/mo / Launch Promo: ₹1,999/mo)**: Scaling agencies (includes HR, Payroll, WhatsApp integrations).
- **Enterprise (Custom)**: Custom SLA, unlimited storage.

---

## 2. Decoupled Storage Strategy

Unlike competitors who bundle storage (which leads to margin dilution or high entry barriers), Ryzion decouples storage entirely. Subscriptions represent operating seats and system workflow capability. Storage capacity is rented independently in high-density blocks:

- **100 GB**: ₹179/mo
- **250 GB**: ₹349/mo
- **500 GB**: ₹649/mo
- **1 TB**: ₹1,199/mo
- **2 TB**: ₹2,199/mo

---

## 3. Reusable Promotion Engine & Campaigns

Ryzion features a central, dynamic Promotion Engine (`src/lib/promotion.ts`) that manages discounts, regional pricing adjustments, and campaigns.

### Founding Member Launch Campaign

To incentivize early adoption during the product launch, Ryzion enforces a launch promo:

- **Locked Rates**: Customers who subscribe during this period lock their rates for **12 months** from the date of signup.
- **Enhanced Annual Discount**: 25% discount for annual billing instead of the standard 20%.
- **Founder Badge**: Displayed as a premium credential badge across portals and profiles.
