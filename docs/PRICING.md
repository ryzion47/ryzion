# Ryzion Product Pricing Specification

This document serves as the official specification and single source of truth for Ryzion's pricing architecture, plans, and business model.

---

## 1. Business Philosophy & Strategy

Ryzion is an **Event Business Operating System** designed to centralize and automate workflows for creative professionals, hosts, and event planners. Rather than position Ryzion solely for weddings, our architecture supports:

- **Wedding Planners** & **Videographers**
- **Photography Studios** & **Decorators**
- **Creative Agencies** & **Freelancers**
- **Corporate Event Companies**

Our billing models are split cleanly between **One-Time Event Licenses** (ideal for individuals/couples hosting single milestones) and **SaaS Subscriptions** (ideal for businesses running ongoing operations).

---

## 2. Customer Segments & Plan Structure

### Personal (One-Time Event Licenses)

For individuals, couples, or organizers launching a single event website. No recurring monthly subscriptions.

| Plan        | Price (INR) | Billing  | Core Inclusions                                                                                                                                           | Storage |
| :---------- | :---------- | :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :------ |
| **Starter** | ₹499        | One-Time | 1 Event Website, RSVP, Guest Management, basic QR Check-in, photo sharing, basic theme, 30 days editing.                                                  | 1 GB    |
| **Premium** | ₹899        | One-Time | Everything in Starter + Premium Themes, Custom Domain mapping, Unlimited editing timeline, AI Invitation Assistant, Advanced Analytics, Priority Support. | 5 GB    |

---

### Business (SaaS Workspace Subscriptions)

For creative agencies, planners, and studios managing multi-project workspaces, team members, and CRM flows.

| Plan                   | Price (INR / Month) | Target Audience              | Core Limits                                                                | Inclusions                                                                                                                                                                |
| :--------------------- | :------------------ | :--------------------------- | :------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Creator**            | ₹1,499/mo           | Freelancers & Solo operators | 1 Organization<br>3 Team Members<br>50 Clients<br>20 Active Events         | CRM, Calendar, Tasks, Website Builder, Digital Invitations, Invoices, AI Assistant, Bring-Your-Own-Storage or purchase add-on.                                            |
| **Studio** _(Popular)_ | ₹3,499/mo           | Growing studios & planners   | 1 Organization<br>15 Team Members<br>Unlimited Clients<br>Unlimited Events | Everything in Creator + Client Gallery Delivery, Studio Payroll, Staff Attendance Tracker, Interactive Client Portal, Advanced Finance & Reports, Dedicated AI Assistant. |
| **Enterprise**         | Custom              | Large agencies & networks    | Unlimited Organizations<br>Unlimited Team Seats<br>Unlimited Events        | Everything in Studio + White Labeling, Custom Domains, Developer API, SSO / Directory Sync, Dedicated Infrastructure, Uptime SLAs, Custom Integrations.                   |

_Note: Business subscriptions billed annually receive a **20% discount**._

---

## 3. Storage Pricing

For businesses needing extra high-speed media delivery storage beyond the plan allocations.

- **100 GB**: ₹300 / month
- **500 GB**: ₹1,200 / month
- **1 TB**: ₹2,000 / month

---

## 4. Workspace Add-ons & Usage Costs

| Add-on Item               | Pricing        | Billing Type |
| :------------------------ | :------------- | :----------- |
| **Extra Team Member**     | ₹199 / month   | Subscription |
| **Extra 100 GB Storage**  | ₹300 / month   | Subscription |
| **Extra 500 GB Storage**  | ₹1,200 / month | Subscription |
| **Extra 1 TB Storage**    | ₹2,000 / month | Subscription |
| **Custom Domain Setup**   | ₹499 / year    | Annual       |
| **White Labeling Option** | ₹2,999 / month | Subscription |
| **WhatsApp API Access**   | Usage Based    | Metered      |
| **SMS Notifications**     | Usage Based    | Metered      |
| **AI Processing Credits** | Usage Based    | Metered      |

---

## 5. Upgrade & Billing Flow Mechanics

### One-Time Upgrades (Personal Tiers)

- Users can upgrade from Starter to Premium by paying the difference (₹400) at any time.
- All Starter event assets, guest data, and custom settings transition seamlessly to Premium.

### SaaS Workspace Upgrades (Business Tiers)

- **Upgrade Path**: When upgrading from Creator to Studio, the billing system calculates pro-rated charges based on the remaining days of the current monthly billing cycle.
- **Plan Downgrades**: Downgrades are scheduled for the end of the current billing cycle. Access to advanced features (e.g. Gallery Delivery, Interactive Client Portal) is locked upon transition.
- **Seat Overages**: If team seats exceed plan bounds, the workspace is automatically charged an additional ₹199/month per extra member starting from the day of invitation acceptance.

---

## 6. FAQ & Future Pricing Notes

### How does "Bring Your Own Storage" work on the Creator plan?

Creator plan subscribers can link their own Cloudflare R2, Backblaze B2, or AWS S3 buckets in their workspace settings to host client media, avoiding default storage charges.

### Can personal websites purchase add-ons?

Yes. Personal event sites can purchase Custom Domain mapping separately for ₹499/year if they are on the Starter tier (Premium includes it).
