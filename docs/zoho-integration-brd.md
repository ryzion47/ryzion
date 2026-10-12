# Zoho Ecosystem — Business Requirements Document & Plan of Action

**Product:** Ryzion OS (EventOS) — the operating system for event businesses
**Prepared:** 2026-10-12
**Status:** Draft for decision — no implementation yet
**Owner:** Riyaz (founder / eng)
**Trigger:** ~$1,050 (~₹90,000) Zoho wallet credit available; evaluate how far it can take the business

> **Purpose of this document.** Ryzion OS is live (Creator 4 Oct, Studio 8 Oct 2026). We already use
> one Zoho service (ZeptoMail). This BRD lays out *everything* Zoho could do for the business, what
> each thing solves, the cost in INR, the risks, and a phase-wise plan — so we can decide what to
> adopt and when, rather than wiring things ad hoc. **Nothing here is built yet.**

---

## 1. Executive summary

- We currently use Zoho for **one** thing: **ZeptoMail** (transactional email — OTP, signup, notifications).
- We have **~₹90,000 in Zoho wallet credit** that will expire. That is enough to fund several Zoho
  services for **multiple years**, so the question is *strategic fit*, not affordability.
- Post-launch, the biggest gaps Zoho can close are: **marketing/lifecycle email** (today we have no
  channel separate from transactional), **customer support/ticketing** (today = one shared mailbox),
  **e-signatures for client contracts** (a *sellable feature*), and **our own B2B sales tracking**.
- **Recommendation:** adopt in phases, starting with the lowest-effort / highest-leverage items that
  use the *free tiers* first, and only spend credit where it clearly pays back. Detailed phasing in §9.
- **Explicitly out of scope / caution:** replacing Razorpay with Zoho Billing (our payment rails are
  already live on Razorpay); any service that duplicates what Ryzion OS already ships to customers.

---

## 2. Current state (what we use today)

| Capability | Today's solution | Zoho involved? |
|---|---|---|
| Framework / hosting | TanStack Start on Vercel | No |
| Database + auth | Supabase (Postgres + Auth, Google sign-in) | No |
| File storage | Backblaze B2 | No |
| CDN + image pipeline | Cloudflare (CDN + derivatives Worker) | No |
| **Transactional email** | **ZeptoMail (Zoho CPaaS)** | **Yes** |
| Payments | Razorpay (orders + webhooks) | No |
| Analytics | Vercel Web Analytics | No |
| Customer-side integrations | Razorpay / WhatsApp / Zoom (configured per workspace by customers) | No |

**Key fact:** Zoho's footprint today is minimal (ZeptoMail only). Everything else is best-of-breed
non-Zoho. That is fine — this BRD is about *selective* adoption, not an "all-in on Zoho One" migration.

---

## 3. Problem statement (post-launch gaps)

Now that we're live, these operational gaps exist and are not well served today:

1. **No marketing/lifecycle email channel.** All email goes through ZeptoMail (transactional). Sending
   onboarding drips, feature announcements, or newsletters through it would **degrade OTP/receipt
   deliverability**. We have no safe way to email our user base at scale.
2. **Support is a single shared mailbox** (hello@ryzionos.com). No ticketing, no SLAs, no history, no
   help center. This does not scale as Studio/Growth customers onboard.
3. **No e-signature flow.** Event businesses run on **client contracts**. We neither use e-sign
   internally nor offer it as a product feature — a clear, sellable gap.
4. **No structured B2B sales tracking.** Leads/demos for *selling Ryzion OS itself* live in ad hoc
   notes, not a pipeline. (Distinct from the in-product CRM we ship to customers.)
5. **Social publishing is manual / partially broken.** We generate IG reels daily; live posting is
   currently broken on the B2 key, and scheduling/analytics are manual.

---

## 4. Why Zoho (strategic rationale)

- **Sunk credit.** ~₹90,000 already paid, expiring. Any fit-for-purpose Zoho service is effectively
  "free" for years before we touch real cash.
- **Consolidation + single vendor billing.** One vendor relationship, one support contact, SSO across
  Zoho apps, data shared between Zoho tools (e.g. Campaigns ↔ CRM ↔ Desk).
- **India data residency (DPDP).** Zoho offers an **India data center**. Given our active DPDP
  compliance work (see `DPDP_PROGRESS.md`), keeping marketing/support/contract data in an India DC is a
  compliance *plus*, not a neutral.
- **We already trust Zoho** for transactional mail, so adding adjacent Zoho services is low-risk.

**Counter-weight (be honest):** Zoho tools are "good enough / great value," not always best-in-class.
Developer ecosystems (webhooks, libraries, docs) are thinner than Stripe/Intercom/etc. Adopt where
*value + credit* beats *polish*, not reflexively.

---

## 5. Scope — services evaluated

| # | Zoho service | Primary job for Ryzion OS | Priority |
|---|---|---|---|
| A | **Zoho Campaigns** | Marketing/lifecycle email (onboarding, announcements, newsletter) | **High** |
| B | **Zoho Desk** | Customer support ticketing + help center | **High** |
| C | **Zoho Sign** | E-signatures — internal contracts + sellable product feature | **Medium-High** |
| D | **Zoho CRM** | *Our own* B2B sales pipeline (selling Ryzion OS) | **Medium** |
| E | **Zoho Social** | Schedule/publish/measure our IG + social content | **Medium** |
| F | **Zoho Forms** | Hosted lead-capture / feedback forms → Campaigns/CRM | **Low** |
| G | **Zoho SalesIQ** | Live chat + visitor tracking on marketing site | **Low** |
| H | **Zoho Analytics** | BI dashboards over product/revenue data | **Low** |
| — | Zoho Billing / Books | Subscription billing / accounting | **Hold** (Razorpay already live) |
| — | Zoho BugTracker / Sprints / Projects | Dev bug/issue tracking | **Skip** (GitHub Issues already fits — see §6.I) |
| — | Zoho Creator / WorkDrive | Low-code apps / file storage | **Skip** (we're a code shop; B2 already) |

---

## 6. What each service solves (requirements + fit)

### A. Zoho Campaigns — marketing & lifecycle email
- **Solves:** gap #1. Gives a bulk-email channel **isolated from ZeptoMail**, protecting transactional
  deliverability.
- **Use cases:** welcome/onboarding drip, feature announcements, upgrade nudges (Creator→Studio→Growth),
  re-engagement of inactive users, newsletter (repurpose reel/IG content).
- **Integration:** push contacts into a mailing list via REST (OAuth refresh-token flow). Natural hook =
  `completeOnboarding` (real signups) → a "Customers" list. Campaigns themselves are composed in the
  dashboard. (A waitlist hook makes sense only if we re-enable the pre-launch coming-soon page.)
- **Build effort:** ~0.5 day for the sync client + 1 hook + tests. One-time CSV import of existing users.
- **Data to sync:** email, name, plan, signup date, org name. Mind DPDP consent/unsubscribe.

### B. Zoho Desk — support ticketing
- **Solves:** gap #2. Turns the shared inbox into real support: tickets, SLAs, assignment, canned
  replies, a self-serve **help center / knowledge base**, and metrics.
- **Use cases:** customer support queue, in-app "Contact support" form → ticket, public docs/FAQ portal.
- **Integration:** two tiers —
  - **Zero-code:** forward hello@ → Desk; use Desk's hosted help center. (Can start today.)
  - **In-app:** a support form in the app calls Desk's API to create tickets with user/plan context.
- **Build effort:** zero-code = hours (mail routing). In-app form = ~1 day.
- **Free tier:** up to **3 agents** free — likely sufficient for a while.

### C. Zoho Sign — e-signatures
- **Solves:** gap #3, and opens a **revenue/feature** angle (contracts are core to event businesses).
- **Use cases (two distinct):**
  1. **Internal:** our own customer agreements, NDAs, partner contracts.
  2. **Product feature:** send-to-sign inside the client portal — customers get client contracts signed.
     This is a differentiator for Studio/Growth tiers.
- **Integration:** Sign REST/API + webhooks for completion events; store signed-doc references against
  bookings/clients. Product-feature path is the bigger build and needs portal scoping (see
  `client-portal-serverfn-scoping` — must stay self-scoped).
- **Build effort:** internal use = minimal (dashboard). Product feature = ~3–5 days (API, portal UI,
  webhook handling, storage, entitlement gating).
- **Free tier is tiny** (5 envelopes/mo) — this is the first place we'd actually spend credit.

### D. Zoho CRM — our own B2B sales
- **Solves:** gap #4. Tracks leads → demos → closed for *selling Ryzion OS*.
- **Note:** **Do not confuse** with the in-product CRM we ship to customers. This is purely internal.
- **Integration:** mostly standalone (dashboard). Optional: new-signup or demo-request → CRM lead via API.
- **Build effort:** standalone = zero-code. API hook = ~0.5 day.
- **Free tier:** up to 3 users.

### E. Zoho Social — social scheduling
- **Solves:** gap #5. Schedule/publish IG/social, track engagement — relevant given the daily reel
  pipeline and the broken B2-key live-posting.
- **Integration:** largely dashboard-based; could feed from `marketing/reel-autopilot` outputs.
- **Build effort:** low (manual/dashboard). Automation optional later.

### F–H. Forms / SalesIQ / Analytics — opportunistic
- **Forms:** hosted lead/feedback forms piping into Campaigns/CRM. Low effort, low urgency.
- **SalesIQ:** live chat + visitor intel on the marketing site. A script tag + config.
- **Analytics:** BI dashboards if/when we want cross-source reporting. Heavier; defer.

### I. Bug tracking — GitHub vs Zoho (evaluated → stay on GitHub)
- **Zoho options:** **BugTracker** (dedicated — custom workflows, business rules, SLAs; free ~3
  users/2 projects, Standard ~$3/user/mo ≈ ₹250–350), **Sprints** (agile/scrum — backlog + sprints;
  free up to 5 users, Standard ~₹350/user/mo), **Projects** (PM with a bug module; Premium ~$5/user/mo).
  (Zoho **Desk** is customer support tickets, not dev bug tracking — different job.)
- **Decision: keep bug tracking in GitHub Issues.** Our code, PRs, branches, and CI already live on
  `ryzion47/ryzion`. GitHub Issues is free, links bugs to commits/PRs (`Fixes #123` auto-closes), and
  keeps engineering in one place. A separate Zoho tracker adds a second system to sync — friction, not
  leverage, for a solo/small dev team. Cost is not the blocker (credit covers it trivially); the
  context-switch is.
- **When to revisit:** only if (a) non-technical people (clients/support) must file bugs without GitHub
  access, (b) we need formal SLAs/business rules on bug resolution, or (c) we adopt team sprints that
  GitHub Issues alone doesn't support.
- **Better-fit pattern instead:** customers report problems via **Zoho Desk** (§6.B) → we triage real
  bugs into **GitHub Issues**. Friendly channel for customers, devs stay in GitHub, no duplicate tracker.

---

## 7. Gap → solution matrix

| Business gap | Zoho service | What changes | Effort |
|---|---|---|---|
| No safe bulk email | Campaigns | Lifecycle/marketing email off ZeptoMail | Low |
| Shared-inbox support | Desk | Ticketing, SLAs, help center | Low–Med |
| No contracts / e-sign | Sign | Internal + sellable send-to-sign | Med–High |
| Ad hoc sales tracking | CRM | Structured B2B pipeline | Low |
| Manual social | Social | Schedule + measure | Low |
| No lead forms | Forms | Hosted capture → CRM/Campaigns | Low |
| No site chat | SalesIQ | Live chat + visitor intel | Low |
| No BI | Analytics | Cross-source dashboards | Med |

---

## 8. Cost analysis (INR — indicative; confirm in Zoho store at checkout, GST 18% extra)

> Figures are from India reseller/partner listings (official pages load prices via JS). Verify exact
> INR + GST at redemption. Most plans bill annually; monthly billing is ~20% dearer.

| Service | Free tier | Entry paid (approx) | Scales by |
|---|---|---|---|
| Campaigns | 2,000 contacts / 6,000 emails/mo | ~₹240–420/mo | contact count |
| Desk | 3 agents | ~₹420–800/agent/mo | agents |
| Sign | 1 user / 5 envelopes/mo | ~₹500–800/user/mo | users |
| CRM | 3 users | ~₹800–1,400/user/mo | users |
| Social | limited | ~₹600–1,200/mo | brands/channels |

**Credit coverage (~₹90,000):**
- Any single service at entry tier (~₹300–800/mo + GST) → **5–15+ years** on credit alone.
- All of Campaigns + Desk + Sign at entry tier (~₹1,500/mo + GST ≈ ₹1,800) → **~4 years** on credit.
- **Conclusion:** cost is not the constraint. Free tiers likely cover the early stage for Campaigns,
  Desk, CRM; Sign is the first real spend.

> **Also evaluate Zoho One** (all-apps bundle, per-user pricing). If we end up wanting 4+ Zoho apps,
> Zoho One may be cheaper than stacking individual subscriptions — compare before Phase 2.

---

## 9. Phased plan of action

> Principle: **free tiers first, lowest effort / highest leverage first, spend credit only where it
> pays back.** Each phase has an exit check before the next.

### Phase 0 — Foundation & decisions (no build) — *this week*
- Confirm **which Zoho data center** our account is on (affects all API domains + DPDP story).
- Redeem/park wallet credit; confirm what it can/can't be applied to.
- Decide Zoho One vs individual subscriptions (depends on how many apps we commit to).
- **Deliverable:** go/no-go per service; this BRD signed off.

### Phase 1 — Zero-code quick wins — *week 1–2*
- **Desk (zero-code):** route hello@ → Desk, stand up a basic help center. *(free tier)*
- **CRM (standalone):** start logging B2B leads/demos in CRM. *(free tier)*
- **Social:** connect IG/channels, start scheduling reels from the dashboard. *(free/low)*
- **Exit check:** are these actually used daily? If yes, proceed to automate.

### Phase 2 — Marketing engine — *week 3–4*
- **Campaigns:** create "Customers" list, one-time CSV import of existing users, build welcome +
  announcement templates. *(free tier to start)*
- **Code:** sync `completeOnboarding` → Campaigns list (the client is spec'd; ~0.5 day). Honor
  consent/unsubscribe (DPDP).
- **Forms (optional):** hosted lead form → Campaigns/CRM.
- **Exit check:** first onboarding drip + one announcement sent; deliverability clean; ZeptoMail
  unaffected.

### Phase 3 — Contracts (the sellable one) — *month 2+*
- **Sign (internal first):** use for our own agreements. *(first real credit spend)*
- **Sign (product feature):** scope send-to-sign in the client portal for Studio/Growth; build API +
  webhook + storage + entitlement gating (~3–5 days). Self-scoped per portal rules.
- **Exit check:** one real client contract signed end-to-end via the portal.

### Phase 4 — Optimize — *ongoing*
- **SalesIQ** on marketing site; **Analytics** dashboards if cross-source reporting is needed.
- Revisit **Zoho One** economics; revisit **Zoho Billing vs Razorpay** only if Razorpay becomes a pain.

---

## 10. Risks & considerations

- **Deliverability discipline:** marketing (Campaigns) must stay **separate** from transactional
  (ZeptoMail). Never merge senders. Warm up the Campaigns domain/subdomain.
- **DPDP / consent:** syncing users into Campaigns/CRM/Desk = processing personal data. Need lawful
  basis, consent capture, unsubscribe, and ideally India DC. Loop into `DPDP_PROGRESS.md`.
- **Data-center lock-in:** Zoho DC is chosen at signup and hard to change later. Decide in Phase 0.
- **Vendor lock-in / polish:** Zoho APIs are serviceable but not best-in-class; avoid deep coupling
  where a swap might be needed (esp. Sign as a product feature — abstract the provider).
- **Billing boundary:** keep **Razorpay** as payment rails. Zoho Billing is a *hold*, not a plan.
- **Scope creep:** do **not** adopt Zoho tools that duplicate what Ryzion OS already ships (in-product
  CRM, galleries, storage). Zoho is for *running the company*, not rebuilding the product.
- **Credit expiry:** track the wallet expiry date; don't let it lapse unused on committed services.

---

## 11. Open questions (for decision)

1. Which **data center** is our Zoho account on? (blocks all API work)
2. **Zoho One** or **individual** subscriptions? (depends on app count — see §8)
3. Is **Sign as a product feature** a near-term priority, or internal-use only for now?
4. Do we want **new signups auto-synced** to Campaigns, or manual/CSV to start?
5. Who owns support in **Desk** day-to-day (agent count drives when we leave the free tier)?
6. What is the **wallet-credit expiry date**?

---

## 12. Appendix — integration notes

- **Auth pattern (all Zoho APIs):** OAuth2 self-client → refresh token → short-lived (~1h) access
  tokens; cache + refresh server-side. Bearer scheme is `Zoho-oauthtoken <token>` (not `Bearer`).
- **DC-specific domains:** `.in` vs `.com` for `accounts.zoho.*` and each product's API host. Must match
  the account's data center. (ZeptoMail currently uses the global `cpaas.zoho.com`.)
- **Best-effort principle:** mirror `email.server.ts` — integrations are gated on env vars, log-and-skip
  when unconfigured, never throw into the primary user action.
- **Natural code hooks:** `completeOnboarding` (signups → Campaigns/CRM), client portal (Sign), in-app
  support form (Desk). Keep all server functions self-scoped per existing portal rules.

---

*End of BRD. No code changes have been made. Next step: Phase 0 decisions in §11.*
