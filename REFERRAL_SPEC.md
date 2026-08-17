# Two-sided referral — engineering spec

Status: **design**, not built. Author: pre-launch growth work, 2026-08-17.
Builds on the phase-1 discount-code backend already shipped (`createStudioSignupOrder` /
`completeStudioSignup` thread `couponCode` through `resolvePromotion`).

> **Phase 1 (done):** an anonymous *discount code* — a `promotions` row of `type:"coupon"`,
> matched by `slug`, that takes money off at signup. No referrer, no reward.
>
> **Phase 2 (this spec):** a *referral code* tied to an existing user. The **referee** (new
> customer) gets a discount; the **referrer** (existing user) earns a reward once the referee
> actually pays. Both sides benefit — hence "two-sided."

---

## 1. Goals & non-goals

**Goals**
- Every studio gets a shareable referral code.
- A referee who signs up with a code gets a one-time discount.
- The referrer earns account credit once the referee converts to a *paid* plan.
- Rewards are **server-authoritative, idempotent, and payment-verified** — impossible to
  forge or double-claim, matching the guarantees the billing paths already hold.

**Non-goals (v1)**
- Cash payouts. Reward is **account credit** only (applied to the referrer's next purchase).
- Multi-level / chain referrals (A→B→C). One hop only.
- Referring existing accounts. Only a *new* paying account qualifies.
- Auto-renewal billing — Ryzion charges per purchase, so credit is applied at the next
  manual purchase/upgrade, not on a recurring cycle.

---

## 2. Core decisions (with recommendations)

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Referrer reward | ₹ account credit · free month · cash | **₹ account credit** — self-contained, no payout rails, reduces their next invoice |
| D2 | When the referrer is rewarded | on referee signup · on referee's first **paid** conversion · after N-day hold | **On first verified paid conversion**, with a **7-day clawback hold** before credit is spendable |
| D3 | Referee benefit | % off · flat ₹ off, one-time | **Flat ₹ or % off the first payment**, configurable; never stacks on the founder offer — referee gets the **better of the two**, not both (protects margin) |
| D4 | Reward amount | fixed · % of referee's first payment | **Fixed ₹ per qualified referral** (predictable liability), Control-Center-configurable |
| D5 | Where the code is entered | new field · reuse the phase-1 promo field | **Reuse the one signup "referral or promo code" field** — server resolves it to a coupon *or* a referral code |
| D6 | Credit balance storage | new column · derived from `billing_ledgers` | **Derived from `billing_ledgers`** (single source of truth: Σ credits − Σ debits), exposed via a helper |
| D7 | Per-referrer cap | none · N rewards · ₹ cap | **A configurable max rewards per referrer** (reuse the `current_claims`/`founder_limit` pattern) to bound abuse & liability |

### Locked values (confirmed 2026-08-17)

| Knob | Value |
|---|---|
| Referrer reward per qualified referral | **₹998** account credit |
| Referee discount | **20% off** the first payment |
| Per-referrer cap | **10** rewards |
| Credit expiry | **none** |
| Code issuance | **every account** (auto) |
| Clawback hold | 7 days (default kept) |

**Referee-discount stacking — default chosen, flag to confirm:** "20% off" is applied to the
price the referee would otherwise pay (i.e. it **stacks** on the founder offer — Creator
₹998 → ₹798). This is the literal reading and the simplest to explain, and during the
founder launch a generous referee deal is the point. If you'd rather protect margin, switch
to *better-of* (max of founder price vs 20%-off-list) — it's a one-line change, flagged in
code.

---

## 3. Data model (new migrations)

Two new tables. Writes are **service-role only** — an owner may read their own referral data
but never write a reward, exactly as `20260808000000` locked the subscription/ledger tables.

### `referral_codes`
```sql
CREATE TABLE public.referral_codes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code          text NOT NULL UNIQUE,          -- short, human-shareable, e.g. AARAV-3F7K
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON public.referral_codes (user_id) WHERE active;  -- one active code per user
```
- Code generated server-side on first request (or at signup), collision-checked.
- RLS: `SELECT` where `user_id = auth.uid()`; no client INSERT/UPDATE.

### `referrals`
The attribution + reward record — one row per referred signup.
```sql
CREATE TYPE public.referral_status AS ENUM ('pending','qualified','rewarded','void');

CREATE TABLE public.referrals (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text NOT NULL,                -- the code used (denormalised for audit)
  referrer_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  referee_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status          public.referral_status NOT NULL DEFAULT 'pending',
  referee_order_id text,                        -- Razorpay order that qualified it
  reward_amount   numeric,                      -- ₹ credited to the referrer (set at reward time)
  referee_discount numeric,                     -- ₹ the referee saved
  created_at      timestamptz NOT NULL DEFAULT now(),
  qualified_at    timestamptz,
  rewarded_at     timestamptz,
  UNIQUE (referee_id)                           -- a referee can be attributed exactly once, ever
);
```
- RLS: `SELECT` where `referrer_id = auth.uid() OR referee_id = auth.uid()`; no client writes.
- `UNIQUE(referee_id)` is the anti-double-attribution guarantee: a person can be referred once.

Referrer **credit balance** is *derived*, not stored:
```sql
-- Σ credits − Σ debits for the user's studio, from the existing ledger.
SELECT COALESCE(SUM(CASE WHEN type='credit' THEN amount ELSE -amount END),0)
FROM public.billing_ledgers WHERE user_id = $1;
```

---

## 4. Lifecycle (state machine)

```
                signup with valid code            referee's 1st payment verified
   (none) ───────────────────────────▶ pending ───────────────────────────▶ qualified
                                          │                                      │
                        self-referral/    │                        7-day hold    │
                        invalid → refused │                        elapses, no   │
                                          │                        refund         ▼
                                          │                                   rewarded
                                          ▼                                      │
   refund / chargeback / referee downgrade to free within hold  ───────────────▶ void
```

- **pending** — created in `completeStudioSignup` when a referral code resolved and the
  referee is a genuinely new account.
- **qualified** — the referee's first paid order is signature+amount verified (reuse the
  existing payment verification). Sets `qualified_at`.
- **rewarded** — after the 7-day clawback hold with no refund, a service-role job credits the
  referrer (`billing_ledgers` `type:"credit"`) and sets `rewarded_at`. **Idempotent**: keyed
  on `referrals.id`, so a retry never double-credits.
- **void** — refund/chargeback on the qualifying order, or referee drops to free during the
  hold. Any already-issued credit is reversed with an offsetting `debit` ledger row.

---

## 5. Integration points (what changes in code)

1. **One signup code field, two resolvers.** The signup "referral or promo code" input already
   feeds `couponCode`. Server-side, resolve in order:
   - matches an active `promotions` `type:"coupon"` → phase-1 discount (done).
   - else matches an active `referral_codes.code` → referee discount **and** stage a `pending`
     referral. Reuse `EligibilityContext.referralCode` (already defined, currently unused).
   - else → "code not valid", no discount.
2. **`createStudioSignupOrder`** — extend the resolver to recognise referral codes and apply the
   referee discount to the Razorpay amount (same server-authoritative path as coupons).
3. **`completeStudioSignup`** — after the account + first payment are verified: if a referral
   code was used and the referee is new, insert the `referrals` row as `pending`/`qualified`.
   Self-referral (referrer_id === referee_id, or same email) is rejected here, server-side.
4. **Reward worker** — a scheduled service-role task (or a hook after the hold) that moves
   `qualified` → `rewarded`, writes the credit ledger row, respecting the per-referrer cap.
5. **Credit application** — when the referrer next creates an order (`createStudioSignupOrder`
   for an upgrade, or the plan/storage checkout), subtract available credit from the amount,
   server-side, and write a matching `debit` ledger row on success.
6. **UI (with the signup rework, after DPDP lands)** — the code field on signup; a "Refer &
   earn" panel in Settings → Billing showing the user's code, share link, referral list, and
   credit balance.

---

## 6. Security & anti-abuse (non-negotiable)

- **Server decides everything.** Discount and reward are computed server-side; the client only
  ever passes a code string. Mirrors the F-series payment guards.
- **Reward only on verified payment.** No reward until the referee's qualifying order passes
  the existing signature + amount verification.
- **Idempotent rewards.** One reward per `referrals.id`; a unique constraint / status guard
  prevents double-credit on retries or concurrent workers.
- **One attribution per person.** `UNIQUE(referee_id)` — a referee can never be re-attributed.
- **No self-referral.** Rejected server-side on `referrer_id === referee_id` and on matching
  verified email; best-effort same-payment-instrument / disposable-email checks.
- **Clawback.** Refund/chargeback on the qualifying order voids the referral and reverses any
  credit with an offsetting ledger entry.
- **Caps & rate limits.** Per-referrer reward cap (D7); the signup code-entry path already sits
  behind the `public_form`/signup rate limits.
- **RLS.** Read-only for owners; all writes service-role, so a user can never forge a reward —
  the same lockdown as `subscriptions`/`billing_ledgers`.

---

## 7. Build phases

- **2a — attribution + referee discount.** Tables + RLS; resolve referral codes at signup;
  apply the referee discount; stage `pending`/`qualified`. *No referrer payout yet.* Fully
  testable (unit: resolver; integration: signup with a code creates a referral row).
- **2b — automated reward.** Hold window, `qualified → rewarded` worker, credit ledger write,
  clawback on refund, per-referrer cap.
- **2c — spend + surface.** Credit auto-applied at the referrer's next purchase; Settings
  "Refer & earn" panel (code, share link, list, balance); referral funnel metrics.

---

## 8. Test plan

- **Resolver** (pure, like `signup-coupon.test.ts`): valid code → referee discount + intent to
  attribute; unknown code → nothing; self-code → rejected; inactive code → nothing.
- **Attribution**: a second signup by the same referee never creates a 2nd `referrals` row
  (`UNIQUE(referee_id)`); self-referral refused.
- **Reward idempotency**: running the reward worker twice credits once.
- **Clawback**: refunding the qualifying order voids the referral and reverses the credit.
- **Credit application**: available credit reduces the next order amount server-side; balance
  never goes negative.
- **Cap**: rewards stop at the per-referrer cap.
- **Stacking**: referee gets the better of referral vs founder offer, never both.

---

## 9. Open questions to confirm before 2a

1. Reward amount per qualified referral (D4) — fixed ₹? suggest a round number tied to one
   month of Creator.
2. Referee discount (D3) — % or flat, and how much?
3. Per-referrer cap (D7) and clawback-hold length (D2, default 7 days)?
4. Does credit **expire**? (Recommend no expiry for v1; simpler and friendlier.)
5. Is the referral code auto-issued to **every** account, or only paid ones?
