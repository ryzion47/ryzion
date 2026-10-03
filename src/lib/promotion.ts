/**
 * Ryzion Centralized Promotion Engine (V3)
 */

import {
  PERSONAL_PLANS,
  BUSINESS_PLANS,
  PersonalPlanConfig,
  BusinessPlanConfig,
} from "./pricing.config";

export interface Promotion {
  id: string;
  campaign_name: string;
  slug: string;
  type: "founder_member" | "coupon" | "regional" | "discount";
  status: "active" | "inactive";
  applies_to: string[]; // e.g. ["starter", "premium", "creator", "studio", "growth"]
  pricing_scope: ("monthly" | "yearly" | "one-time" | "storage" | "addon")[];
  discount_type: "flat" | "percentage" | "custom_price";
  discount_value: number; // percentage or flat amount
  custom_price?: Record<string, number>; // maps plan ID to custom price
  founder_limit?: number;
  current_claims?: number;
  start_date?: string;
  end_date?: string;
  annual_discount?: number; // e.g. 25 for 25% discount on yearly
  allow_price_lock: boolean;
  price_lock_months?: number; // e.g. 12
  show_banner: boolean;
  show_countdown: boolean;
  show_badge: boolean;
  priority: number;
}

export interface EligibilityContext {
  orgId?: string;
  country?: string; // e.g. "IN"
  currency?: string; // e.g. "INR"
  userSegment?: string; // e.g. "wedding-planner" | "photographer"
  referralCode?: string;
  couponCode?: string;
  invitationCode?: string;
  eventType?: string;
}

export interface ResolvedPricing {
  originalPrice: number; // base price before promo
  discountAmount: number; // discount applied
  finalPrice: number; // final total price
  promotionApplied: Promotion | null;
  annualDiscountApplied: number; // annual discount percentage applied (e.g. 20 or 25)
  founderStatus: boolean;
  priceLockExpiry: string | null;
}

// Global active promotions source of truth (simulates promotions table data)
export const ACTIVE_PROMOTIONS: Promotion[] = [
  {
    id: "founder_member_launch_2026",
    campaign_name: "Founding Member Launch",
    slug: "founding-member",
    type: "founder_member",
    status: "active",
    applies_to: ["starter", "premium", "creator", "studio", "growth"],
    pricing_scope: ["monthly", "yearly", "one-time"],
    discount_type: "custom_price",
    discount_value: 0,
    custom_price: {
      starter: 399,
      premium: 699,
      creator: 998,
      studio: 1498,
      growth: 1999,
    },
    annual_discount: 25, // 25% for Founding Members
    allow_price_lock: true,
    price_lock_months: 12,
    show_banner: true,
    show_countdown: true,
    show_badge: true,
    priority: 100,
  },
];

/**
 * Resolves pricing and discounts for any plan using the active promotions and context.
 *
 * `offerActive` must be the SAME value on the server as on the pricing page. It is
 * what the superadmin's offer toggle and countdown control, and it changes the price
 * charged — not just the price displayed. Passing the default from a billing path
 * quotes one number and charges another. Server callers should get it from
 * `resolveFounderOfferState()` in promotion.server.ts.
 *
 * `promotions` defaults to the hardcoded list so pure/unit callers stay deterministic.
 * Server callers should pass `fetchActivePromotionsFromDb()` so a campaign edited in
 * the admin takes effect without a deploy.
 */
export function resolvePromotion(
  planId: string,
  billingPeriod: "monthly" | "yearly" | "one-time",
  context: EligibilityContext = {},
  offerActive: boolean = true,
  promotions: Promotion[] = ACTIVE_PROMOTIONS,
): ResolvedPricing {
  // 1. Get Base Plan Details
  const personalPlan = PERSONAL_PLANS.find((p) => p.id === planId);
  const businessPlan = BUSINESS_PLANS.find((p) => p.id === planId);

  if (!personalPlan && !businessPlan) {
    throw new Error(`Plan ID "${planId}" not found in pricing configurations.`);
  }

  const isOneTime = personalPlan !== undefined;
  const originalBase = isOneTime ? personalPlan.price : businessPlan!.priceMonthly;

  if (originalBase === -1) {
    // Custom/Enterprise pricing
    return {
      originalPrice: -1,
      discountAmount: 0,
      finalPrice: -1,
      promotionApplied: null,
      annualDiscountApplied: 0,
      founderStatus: false,
      priceLockExpiry: null,
    };
  }

  // 2. If offer is disabled by SuperAdmin, return base pricing with no promo
  if (!offerActive) {
    let basePrice = originalBase;
    let annualDisc = 0;
    if (billingPeriod === "yearly") {
      annualDisc = 20; // standard annual discount
      basePrice = originalBase * 12 * (1 - annualDisc / 100);
    }
    return {
      originalPrice: billingPeriod === "yearly" ? originalBase * 12 : originalBase,
      discountAmount: billingPeriod === "yearly" ? originalBase * 12 - Math.round(basePrice) : 0,
      finalPrice: Math.round(basePrice),
      promotionApplied: null,
      annualDiscountApplied: annualDisc,
      founderStatus: false,
      priceLockExpiry: null,
    };
  }

  // 3. Filter Eligible Promotions
  const nowMs = Date.now();
  const eligiblePromos = promotions.filter((promo) => {
    if (promo.status !== "active") return false;

    // Check plan support
    if (!promo.applies_to.includes(planId)) return false;

    // Check pricing scope
    if (!promo.pricing_scope.includes(billingPeriod)) return false;

    // Honour the campaign window. Checked here rather than only in the DB query
    // because this function is also the one billing paths price from, and an
    // expired campaign must stop discounting even if a caller hands it over.
    if (promo.start_date && new Date(promo.start_date).getTime() > nowMs) return false;
    if (promo.end_date && new Date(promo.end_date).getTime() < nowMs) return false;

    // A founder campaign that has hit its cap is no longer an offer to anyone.
    if (
      promo.type === "founder_member" &&
      promo.founder_limit != null &&
      (promo.current_claims ?? 0) >= promo.founder_limit
    ) {
      return false;
    }

    // If coupon code required (type coupon) and does not match
    if (promo.type === "coupon" && context.couponCode !== promo.slug) return false;

    // Filter by Event Type (for invitation accounts)
    if (context.eventType && planId === "starter" && context.eventType !== "wedding") {
      // Future filter option
    }

    return true;
  });

  // 3. Resolve Priority (Highest priority number wins)
  eligiblePromos.sort((a, b) => b.priority - a.priority);
  const appliedPromo = eligiblePromos[0] || null;

  // 4. Calculate pricing
  let originalPrice = originalBase;
  let finalPrice = originalBase;
  // Yearly billing always carries at least the standalone 20% annual discount.
  // A promo may offer a BIGGER annual discount (e.g. a 25% founder campaign), in
  // which case its value wins — but the two are never stacked, and yearly is
  // never left without the 20% floor even if a promo sets annual_discount to 0.
  const annualDiscountApplied =
    billingPeriod === "yearly" ? Math.max(20, appliedPromo?.annual_discount ?? 20) : 0;

  if (appliedPromo) {
    if (
      appliedPromo.discount_type === "custom_price" &&
      appliedPromo.custom_price?.[planId] !== undefined
    ) {
      finalPrice = appliedPromo.custom_price[planId];
    } else if (appliedPromo.discount_type === "percentage") {
      finalPrice = originalPrice - (originalPrice * appliedPromo.discount_value) / 100;
    } else if (appliedPromo.discount_type === "flat") {
      finalPrice = Math.max(0, originalPrice - appliedPromo.discount_value);
    }
  }

  // Handle annual calculation
  if (billingPeriod === "yearly") {
    // Original price for yearly is monthly * 12 (with standard 20% discount if no promo)
    const monthlyBase = finalPrice;
    originalPrice = originalBase * 12; // true original yearly price

    // Apply annual discount — never below the standalone 20% yearly floor.
    const standardDiscount = Math.max(20, appliedPromo?.annual_discount ?? 20);
    finalPrice = monthlyBase * 12 * (1 - standardDiscount / 100);
  }

  const discountAmount = originalPrice - finalPrice;
  const founderStatus = appliedPromo?.type === "founder_member";
  let priceLockExpiry: string | null = null;

  if (founderStatus && appliedPromo.allow_price_lock && appliedPromo.price_lock_months) {
    const expiry = new Date();
    expiry.setMonth(expiry.getMonth() + appliedPromo.price_lock_months);
    priceLockExpiry = expiry.toISOString();
  }

  return {
    originalPrice: Math.round(originalPrice),
    discountAmount: Math.round(discountAmount),
    finalPrice: Math.round(finalPrice),
    promotionApplied: appliedPromo,
    annualDiscountApplied,
    founderStatus,
    priceLockExpiry,
  };
}
