import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Sparkles,
  ShieldCheck,
  Mail,
  Lock,
  User,
  Briefcase,
  CheckCircle2,
  KeyRound,
  Loader2,
  Gift,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { isGoogleAuthEnabled } from "@/lib/env";
import { GoogleSignInButton, GOOGLE_NO_ACCOUNT_KEY } from "./google-sign-in-button";
import { performRoleBasedRedirect } from "@/lib/domain";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { RyzionLogo } from "@/components/brand/logo";
import { Route } from "@/routes/signup";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { resolvePromotion } from "@/lib/promotion";
import {
  STORAGE_TIERS,
  BUSINESS_PLANS,
  PERSONAL_PLANS,
  storageChargePrice,
  storageMonthlyShown,
} from "@/lib/pricing.config";
import { isStudioAvailable } from "@/lib/launch";
import type { Promotion } from "@/lib/promotion";
import {
  createStudioSignupOrder,
  completeStudioSignup,
  checkSignupEmailAvailable,
  previewSignupCode,
} from "@/lib/auth.functions";
import { getPublicPricingData } from "@/lib/platform-admin.functions";

import { authErrorMessage } from "@/lib/auth-error";
import { track } from "@/lib/analytics";
import { recordConsent } from "@/lib/consent.functions";
import {
  ConsentCheckboxes,
  ConsentFootnote,
  initialConsentState,
  requiredConsentsGiven,
  toDecisions,
  type ConsentState,
} from "@/components/ryzion/consent-checkboxes";
import type { ConsentPurpose } from "@/lib/consent";
import { REFEREE_REWARD_MONTHS } from "@/lib/referral";

const SIGNUP_CODE_KEY = "ryzion:signup-code";
const SIGNUP_CODE_TTL_MS = 30 * 86400000;

/**
 * Why a code did not apply, in the customer's words. Keyed by the `reason` the server
 * returns for a KNOWN influencer coupon; anything else (an unknown code, a self-referral,
 * a typo) falls through to `default`, which deliberately does not distinguish between them
 * — telling a stranger which codes exist would turn this into a way to go fishing for them.
 */
const CODE_REJECTION_TEXT: Record<string, string> = {
  cap_reached: "This code has been fully claimed — all the spots are taken.",
  expired: "This code has expired.",
  not_started: "This code isn't active yet.",
  inactive: "This code is no longer active.",
  yearly_only: "This code only applies to yearly billing. Switch to yearly to use it.",
  rate_limited: "Too many attempts — wait a moment and try again.",
  default: "We couldn't apply that code. Check it and try again.",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Marketing is a separate, optional tick — never bundled into the account one.
 * s.6(1) requires consent to be unconditional, and making a trial contingent on
 * accepting marketing is the textbook example of what that forbids.
 */
const SIGNUP_PURPOSES: ConsentPurpose[] = ["account_service", "marketing_email"];

function loadRazorpay() {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function SignUpPage() {
  // Router-supplied search, so the server and the client agree. Reading
  // window.location.search here instead made the server always fall through to
  // the STUDIO default — see the note on validateSearch in @/routes/signup.
  const search = Route.useSearch();
  // FREE is the default. It used to be STUDIO, so a bare /signup — and every
  // "Start Free" button on the site — dropped the visitor onto a ₹13,482
  // checkout instead of the free trial they were promised.
  // The link (?plan=&billing=&storage=) seeds the initial choice, but /signup is
  // self-contained: the visitor can change plan, billing, storage and business type and
  // enter a referral/promo code right here. So these are state, seeded once from the URL.
  const initialPlan = ((): "FREE" | "CREATOR" | "STUDIO" | "STARTER" | "PREMIUM" => {
    const u = (search.plan || "FREE").toUpperCase();
    if (u === "CREATOR") return "CREATOR";
    if (u === "STARTER" || u === "STANDARD") return "STARTER";
    if (u === "PREMIUM") return "PREMIUM";
    // Studio is not on sale until its launch moment — a ?plan=STUDIO link before
    // then lands on Creator instead of a plan the user can't actually buy.
    if (u === "STUDIO") return isStudioAvailable() ? "STUDIO" : "CREATOR";
    return "FREE";
  })();
  const studioLive = isStudioAvailable();
  const [plan, setPlan] = useState(initialPlan);
  const [billing, setBilling] = useState<"monthly" | "yearly">(
    (search.billing || "yearly").toLowerCase() === "monthly" ? "monthly" : "yearly",
  );
  // A "Contact Sales" storage tier (priceMonthly <= 0, e.g. 5 TB) is never
  // self-serve purchasable. If one is seeded via ?storage= it must be dropped —
  // otherwise it prices to ₹0 here yet still gets provisioned, handing the tier
  // out for free. Only accept a seeded tier that has a real self-serve price.
  const [storageTierId, setStorageTierId] = useState(() => {
    const seeded = search.storage || "";
    const tier = STORAGE_TIERS.find((s) => s.id === seeded);
    return tier && tier.priceMonthly > 0 ? seeded : "";
  });
  // Business type folds onboarding into signup, so there is no separate step after. Only the
  // verticals with a working workspace — the values match SELECTABLE_BUSINESS_TYPES server-side.
  const [businessType, setBusinessType] = useState<"photography" | "planner" | "videography">(
    "photography",
  );

  const isFree = plan === "FREE";
  const isOneTime = plan === "STARTER" || plan === "PREMIUM";
  const planIdForPromo =
    plan === "STARTER" ? "starter" : plan === "PREMIUM" ? "premium" : plan.toLowerCase();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [studioName, setStudioName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const _recordConsent = useServerFn(recordConsent);
  const [consent, setConsent] = useState<ConsentState>(() => initialConsentState(SIGNUP_PURPOSES));
  const consentGiven = requiredConsentsGiven(SIGNUP_PURPOSES, consent);

  // Email verification gate. Nothing below the email field can be submitted —
  // no account finished, no rupee charged — until the visitor types back a code
  // we mailed to the address they typed in. `verifiedEmail` records WHICH
  // address was proven, so editing the field after the fact re-locks the form
  // instead of carrying the proof over to a stranger's inbox.
  const [otpStage, setOtpStage] = useState<"idle" | "sent" | "verified">("idle");
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  const normalizedEmail = email.trim().toLowerCase();
  const emailVerified = otpStage === "verified" && verifiedEmail === normalizedEmail;

  // Referral / influencer-coupon code. Prefilled from ?code=, which is what /r/:code
  // redirects to after counting the click, so a visitor arriving from an influencer's link
  // never has to type it. What it is WORTH is decided by the server, every time — this
  // component only displays the answer.
  const [couponCode, setCouponCode] = useState(search.code ?? "");
  // The code from a /r/<code> link, kept on this device for 30 days: it lived only in the
  // address bar, so a visitor who looked at Pricing or "Sign in instead" and came back lost it
  // (QA 25 Dec, ISSUE-074). Also what the invite banner below names.
  const [invitedCode, setInvitedCode] = useState<string | null>(search.code?.trim() || null);
  useEffect(() => {
    try {
      const fromLink = search.code?.trim().toUpperCase();
      if (fromLink) {
        window.localStorage.setItem(
          SIGNUP_CODE_KEY,
          JSON.stringify({ code: fromLink, at: Date.now() }),
        );
        return;
      }
      const raw = window.localStorage.getItem(SIGNUP_CODE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { code?: string; at?: number };
      if (!saved.code || !saved.at || Date.now() - saved.at > SIGNUP_CODE_TTL_MS) {
        window.localStorage.removeItem(SIGNUP_CODE_KEY);
        return;
      }
      setInvitedCode(saved.code);
      setCouponCode((cur) => cur || saved.code!);
    } catch {
      /* storage blocked: the code still works from the link itself */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [codeChecking, setCodeChecking] = useState(false);
  const [codeResult, setCodeResult] = useState<{
    applied: boolean;
    planPrice: number;
    discount: number;
    months: number;
    kind: string | null;
    label: string | null;
    reason: string | null;
  } | null>(null);

  const createOrder = useServerFn(createStudioSignupOrder);
  const checkCode = useServerFn(previewSignupCode);
  const completeSignup = useServerFn(completeStudioSignup);
  const checkEmailAvailable = useServerFn(checkSignupEmailAvailable);
  const fetchPricing = useServerFn(getPublicPricingData);

  // The founder offer's live state is the SERVER's call — a countdown that has run out, or an
  // offer switched off, means standard pricing. The page used to assume the offer was always
  // live (resolvePromotion defaults offerActive=true), so it quoted the founder price while the
  // server charged standard — a visitor saw ₹8,982 and was billed ₹10,541. Fetch the real state
  // (and the DB promotions the server prices from) and compute with THEM, so the quote always
  // matches the charge. Before the fetch resolves we assume the offer is OFF (standard pricing):
  // SSR then renders the ordinary price, which is correct whenever the offer is not running, so
  // the number never visibly corrects itself. When the offer IS live the price only drops once
  // the fetch confirms it — a quieter change than the founder→standard jump the live default gave.
  const [offerState, setOfferState] = useState<{ live: boolean; promotions: Promotion[] } | null>(
    null,
  );
  useEffect(() => {
    let alive = true;
    fetchPricing()
      .then((res: any) => {
        if (alive)
          setOfferState({ live: res?.offerLive !== false, promotions: res?.promotions ?? [] });
      })
      .catch(() => {
        /* keep the standard-pricing default until (if ever) the offer is confirmed live */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const navigate = useNavigate();

  // Sent here from /login by a Google sign-in with no account behind it (see
  // resolveGoogleLogin). Say why, once.
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(GOOGLE_NO_ACCOUNT_KEY)) {
        window.sessionStorage.removeItem(GOOGLE_NO_ACCOUNT_KEY);
        toast.info("No Ryzion OS account for that Google address yet. Create one below.");
      }
    } catch {
      /* storage blocked: no notice, nothing else changes */
    }
  }, []);

  // Resend cooldown countdown, same 60s budget the phone OTP on /login uses.
  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  // Resolve Pricing using dynamic Promotion engine.
  // FREE has no pricing.config entry and resolvePromotion throws on an unknown
  // plan id, so it must not be called on the free path.
  const pricing = isFree
    ? { originalPrice: 0, discountAmount: 0, finalPrice: 0 }
    : resolvePromotion(
        planIdForPromo,
        isOneTime ? "one-time" : billing,
        {},
        // The server's live state and promotions, so the client price == the charged price.
        offerState?.live ?? false,
        offerState?.promotions && offerState.promotions.length > 0
          ? offerState.promotions
          : undefined,
      );

  // The actual yearly saving for the toggle badge: 25% while the founder offer is live, 20%
  // once it lapses. Read from the same resolvePromotion the price uses, so the badge can never
  // claim a discount the checkout won't apply. 0 for FREE/one-time, where there is no yearly.
  const yearlyDiscountPct =
    isFree || isOneTime
      ? 0
      : resolvePromotion(
          planIdForPromo,
          "yearly",
          {},
          offerState?.live ?? false,
          offerState?.promotions && offerState.promotions.length > 0
            ? offerState.promotions
            : undefined,
        ).annualDiscountApplied;

  // Resolve storage addon price
  const storageOpt = STORAGE_TIERS.find((s) => s.id === storageTierId);
  let storagePrice = 0;
  if (!isFree && !isOneTime && storageOpt && storageOpt.priceMonthly > 0) {
    storagePrice = storageChargePrice(storageOpt.priceMonthly, billing);
  }

  // The plan price the server last quoted for the typed code, else the undiscounted one.
  // Storage is added on top either way — no code discounts it.
  const planPayable = codeResult?.applied ? codeResult.planPrice : pricing.finalPrice;
  const amount = planPayable + storagePrice;

  const resolvedPlanName = isFree
    ? "Free Trial"
    : isOneTime
      ? plan === "STARTER"
        ? "Invitation"
        : "Invitation Pro"
      : plan === "CREATOR"
        ? "Creator"
        : "Studio";

  // Google signup (ID-token flow — see GoogleSignInButton). The button only renders once the
  // required consent is ticked, so by now the session exists AND consent was given.
  async function onGoogleSignedUp(user: SupabaseUser) {
    setError(null);

    // Same receipt as the email path, keyed to the Google account's address and user id.
    void _recordConsent({
      data: {
        collectionPoint: "signup",
        subjectKind: "user",
        subjectEmail: user.email?.toLowerCase() || undefined,
        userId: user.id,
        decisions: toDecisions(SIGNUP_PURPOSES, consent),
      },
    }).catch(() => {
      /* never block a signup on the ledger */
    });

    // Save selected checkout config to sessionStorage so we can restore it on welcome/onboarding
    // (same-origin envs), and carry it in the URL for the cross-origin hop to app.<domain>.
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("ryzion.pending_signup_plan", plan);
      window.sessionStorage.setItem("ryzion.pending_signup_billing", billing);
      if (storageTierId) {
        window.sessionStorage.setItem("ryzion.pending_signup_storage", storageTierId);
      }
      if (studioName.trim()) {
        window.sessionStorage.setItem("ryzion.pending_signup_studio", studioName.trim());
      }
    }

    await performRoleBasedRedirect(user.id, navigate, {
      plan,
      billing,
      storage: storageTierId || undefined,
      studio: studioName.trim() || undefined,
    });
  }

  // Step 1 of the gate: mail a 6-digit code to the address in the form.
  //
  // signInWithOtp with shouldCreateUser creates the auth user now, unconfirmed
  // and without a password — it is a placeholder, not an account. Nothing that
  // makes it a real customer (profile type, organization, subscription,
  // payment) happens until the code comes back, and checkSignupEmailAvailable
  // treats such a placeholder as a free address so an abandoned signup never
  // locks anyone out of their own email.
  async function handleSendCode() {
    setError(null);
    setOtpNotice(null);

    if (!EMAIL_RE.test(normalizedEmail)) {
      return setError("Enter a valid email address first.");
    }

    setOtpBusy(true);
    try {
      const res = await checkEmailAvailable({ data: { email: normalizedEmail } });
      if (!res.allowed) {
        return setError(res.message ?? "Too many attempts. Try again shortly.");
      }
      if (!res.available) {
        return setError("That email already has a Ryzion OS account. Sign in instead.");
      }

      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: normalizedEmail,
        options: {
          shouldCreateUser: true,
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
            ...(studioName.trim() ? { studio_name: studioName.trim() } : {}),
            country: "India",
          },
        },
      });

      // Through authErrorMessage: a failed SMTP send comes back from Supabase
      // as a 500 with an empty body, and rendering that raw put a literal "{}"
      // in front of the user.
      if (otpErr) return setError(authErrorMessage(otpErr, "Could not send the code."));

      setOtpStage("sent");
      setOtpCode("");
      setOtpCooldown(60);
      // No expiry promised in the copy: how long a code lives is a Supabase
      // project setting, so any number hard-coded here is a lie waiting for
      // someone to change that setting.
      setOtpNotice(
        `We sent a verification code to ${normalizedEmail}. Enter it below to continue.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the verification code.");
    } finally {
      setOtpBusy(false);
    }
  }

  // Step 2: the code comes back. A correct one confirms the address and signs
  // the visitor in, which is what lets the rest of the flow write as them.
  async function handleVerifyCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setOtpNotice(null);

    const code = otpCode.trim();
    if (code.length < 6 || code.length > 8) {
      return setError("Enter the verification code from your email.");
    }

    setOtpBusy(true);
    try {
      const { data: verified, error: verifyErr } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: code,
        type: "email",
      });

      if (verifyErr || !verified.session) {
        // Supabase answers a wrong OR an expired code with the same
        // "Token has expired or is invalid", which reads as though the code was
        // never going to work. Say what to do about it instead.
        const raw = verifyErr?.message ?? "";
        return setError(
          /expired|invalid/i.test(raw)
            ? "That code is wrong or has expired. Check the latest email, or send a new code."
            : authErrorMessage(verifyErr, "That code did not match. Check it and try again."),
        );
      }

      setVerifiedEmail(normalizedEmail);
      setOtpStage("verified");
      setOtpCode("");
      toast.success("Email verified.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify that code.");
    } finally {
      setOtpBusy(false);
    }
  }

  // Signing out matters here: a verified session belongs to one address, and
  // the paid path completes the signup as whoever is signed in. Keeping the old
  // session while the form showed a new email is how you charge one person and
  // hand the workspace to another.
  async function handleUseDifferentEmail() {
    setError(null);
    setOtpNotice(null);
    setOtpStage("idle");
    setOtpCode("");
    setOtpCooldown(0);
    setVerifiedEmail(null);
    await supabase.auth.signOut();
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // The submit button only renders once the address is verified, so this is
    // the backstop for a stale render or a form submitted with Enter.
    if (!emailVerified) {
      return setError("Verify your email address before continuing.");
    }

    if (!requiredConsentsGiven(SIGNUP_PURPOSES, consent)) {
      return setError("Please agree to the processing needed to create your account.");
    }

    // Fire before the account work starts. If signup then fails the receipt records
    // a consent for an account that never existed, which is harmless; the reverse —
    // an account created with no record of what was agreed — is not.
    void _recordConsent({
      data: {
        collectionPoint: "signup",
        subjectKind: "user",
        subjectEmail: email.trim().toLowerCase() || undefined,
        decisions: toDecisions(SIGNUP_PURPOSES, consent),
      },
    }).catch(() => {
      /* never block a signup on the ledger */
    });

    setLoading(true);

    // FREE trial: create the account and stop. No Razorpay, no order.
    // The organization, its FREE plan and its trial_ends_at are all set
    // server-side by onboardStudio() once the user reaches /app/welcome —
    // nothing here decides the plan, because the client cannot be trusted to.
    if (isFree) {
      if (
        !firstName.trim() ||
        !lastName.trim() ||
        !email.trim() ||
        !password.trim() ||
        !studioName.trim()
      ) {
        setLoading(false);
        return setError("All fields are required.");
      }
      try {
        // Not signUp(): the account already exists and the address is already
        // confirmed — verifyOtp created it and signed us in. What is still
        // missing is the password and the profile metadata, so fill those in.
        const { error: claimErr } = await supabase.auth.updateUser({
          password: password,
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            full_name: `${firstName} ${lastName}`,
            studio_name: studioName.trim(),
            // Business type collected here so onboarding at /app/welcome is pre-filled.
            company_type: businessType,
            country: "India",
          },
        });

        if (claimErr) {
          throw new Error(claimErr.message);
        }

        if (typeof window !== "undefined" && studioName.trim()) {
          window.sessionStorage.setItem("ryzion.pending_signup_studio", studioName.trim());
        }

        track("Signup", { type: "studio_trial" });
        toast.success("Account created. Your 14-day free trial has started.");
        window.location.href = "/app/welcome";
      } catch (err) {
        setError(err instanceof Error ? err.message : "Registration failed.");
        setLoading(false);
      }
      return;
    }

    if (isOneTime) {
      if (!firstName.trim() || !lastName.trim() || !email.trim() || !password.trim()) {
        setLoading(false);
        return setError("All fields are required.");
      }
      try {
        // As on the free path: claim the verified account rather than creating
        // a second one. This also retires the old "confirm email is enabled, so
        // there is no session yet" branch — the code exchange upstream
        // guarantees both a confirmed address and a session by this point.
        const { data: claimed, error: claimErr } = await supabase.auth.updateUser({
          password: password,
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            full_name: `${firstName} ${lastName}`,
            country: "India",
          },
        });

        if (claimErr || !claimed.user) {
          throw new Error(claimErr?.message ?? "Failed to create account");
        }

        // The trigger handle_new_user() already created the profile row; update
        // it rather than
        // upserting, because PostgREST compiles upsert to INSERT ... ON CONFLICT
        // and public.profiles has no INSERT policy — only "own profile read"
        // (SELECT) and "own profile update" (UPDATE).
        //
        // Non-fatal by design: the profile already exists and onboardInvitation
        // sets user_type server-side with the service role. Failing the whole
        // signup over one metadata column is what made this a dead end before.
        const { error: profErr } = await supabase
          .from("profiles")
          .update({
            email: email.trim().toLowerCase(),
            full_name: `${firstName} ${lastName}`,
            user_type: "INVITATION",
          })
          .eq("id", claimed.user.id);

        if (profErr) {
          console.warn("Could not set profile user_type at signup:", profErr.message);
        }

        track("Signup", { type: "invitation" });
        // Carry the chosen plan into onboarding, which collects the event details and then takes
        // payment for exactly this plan. Without it onboarding couldn't tell what was picked and
        // created an unpaid draft instead — the ₹899 shown here was never charged.
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem("ryzion.pending_signup_plan", plan);
        }
        toast.success("Account created — now tell us about your event.");
        // "STARTER" is this page's internal name for the ₹499 Invitation plan; everywhere else
        // (and in the database) it is STANDARD, which onboarding also accepts.
        window.location.href = `/app/welcome?plan=${plan === "STARTER" ? "STANDARD" : plan}`;
      } catch (err: any) {
        setError(err.message || "Registration failed.");
        setLoading(false);
      }
      return;
    }

    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !email.trim() ||
      !password.trim() ||
      !studioName.trim()
    ) {
      setLoading(false);
      return setError("All fields are required.");
    }

    try {
      const rzpLoaded = await loadRazorpay();
      if (!rzpLoaded) {
        setLoading(false);
        return setError("Failed to load Razorpay checkout script.");
      }

      const order = await createOrder({
        data: {
          plan,
          billing,
          email: email.trim().toLowerCase(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          studioName: studioName.trim(),
          password,
          storage: storageTierId || undefined,
          businessType,
          couponCode: couponCode.trim() || undefined,
        },
      });

      const options = {
        key: order.razorpayKeyId,
        amount: Math.round(order.amount * 100),
        currency: "INR",
        name: "Ryzion OS",
        description: `${plan} Workspace Registration - ${billing}`,
        order_id: order.razorpayOrderId,
        handler: async function (response: any) {
          try {
            setLoading(true);
            if (!response.razorpay_payment_id || !response.razorpay_signature) {
              throw new Error("Razorpay did not return a valid payment id / signature.");
            }
            await completeSignup({
              data: {
                orderId: order.razorpayOrderId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                signupData: {
                  plan,
                  billing,
                  email: email.trim().toLowerCase(),
                  firstName: firstName.trim(),
                  lastName: lastName.trim(),
                  studioName: studioName.trim(),
                  password,
                  storage: storageTierId || undefined,
                  businessType,
                  // The SAME code the order was created with, so the recorded subscription
                  // matches the charge and the coupon is redeemed against the right campaign.
                  couponCode: couponCode.trim() || undefined,
                },
              },
            });

            // Auto-login
            const { error: signInErr } = await supabase.auth.signInWithPassword({
              email: email.trim().toLowerCase(),
              password: password,
            });

            track("Signup", { type: "studio_paid" });
            try {
              window.localStorage.removeItem(SIGNUP_CODE_KEY);
            } catch {
              /* nothing saved, or storage blocked */
            }
            if (signInErr) {
              toast.success("Registration completed! Please sign in.");
              navigate({ to: "/login" });
            } else {
              toast.success("Workspace created successfully! Welcome to Ryzion OS.");
              window.location.href = "/app";
            }
          } catch (err: any) {
            setError(err.message || "Failed to complete registration.");
            setLoading(false);
          }
        },
        prefill: {
          name: `${firstName} ${lastName}`,
          email: email,
          contact: "",
        },
        // Hide EMI (and the pay-later bundle) from the checkout — subscriptions
        // aren't a good fit for instalments. Other methods stay enabled.
        method: {
          emi: false,
          paylater: false,
        },
        theme: {
          color: "#4A5BE0",
        },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
      setLoading(false);
    } catch (err: any) {
      setError(err.message || "Registration failed.");
      setLoading(false);
    }
  }

  // For the paid subscription plans (Creator/Studio), the feature list is sourced from
  // BUSINESS_PLANS — the same config the public pricing page uses — so signup can never drift
  // from it or miss a feature. The included storage is prepended (the config keeps it in a
  // separate storageDesc field, so it was absent from the feature list before), and any extra
  // storage the visitor picked is shown as its own line.
  const subPlan =
    plan === "CREATOR" || plan === "STUDIO"
      ? BUSINESS_PLANS.find((p) => p.dbKey === plan)
      : undefined;

  // Mirrors the FREE row seeded into subscription_limits by
  // 20260807010000_free_trial_plan.sql. Change both together.
  const features = isFree
    ? [
        "14 days, no card required",
        "1 organization",
        "1 team member",
        "1 client",
        "1 event",
        "5 GB storage included",
        "Upgrade any time to unlock more",
      ]
    : subPlan
      ? [
          `${subPlan.storageDesc.replace(/ Included$/i, "")} storage included`,
          ...subPlan.features,
          ...(storageOpt && storagePrice > 0 ? [`+ ${storageOpt.size} extra storage add-on`] : []),
        ]
      : // Invitation plans read the same PERSONAL_PLANS config as the pricing page, so the two
        // can't drift apart again (this list once still promised "bride.ryzion" subdomains).
        (PERSONAL_PLANS.find((p) => p.dbKey === (plan === "PREMIUM" ? "PREMIUM" : "STANDARD"))
          ?.features ?? []);

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#4A5BE0]/30 py-12 relative overflow-hidden flex items-center justify-center">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.08),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.07),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.01)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="w-full max-w-5xl z-10 px-6">
        <div className="grid gap-8 lg:grid-cols-12 items-stretch">
          {/* Left Column: Pricing & Features Info */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-5 flex flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.02] p-8 backdrop-blur-2xl space-y-8"
          >
            <div className="space-y-6">
              <RyzionLogo size={34} tone="dark" className="text-white" />

              {/* Someone shared their link: say so and what it's worth. The page used to look like
                  a plain sign-up, and the code box is hidden on the Free plan it opens on
                  (ISSUE-074). Neutral on purpose: it doesn't reveal whether the code is real
                  (only the server's quote does, when it's applied). */}
              {invitedCode && !isOneTime && (
                <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.06] p-4 text-xs leading-relaxed text-white/75">
                  <div className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Gift className="h-4 w-4 text-emerald-300" /> You were invited
                  </div>
                  Your code{" "}
                  <span className="font-mono font-semibold text-white">{invitedCode}</span> is
                  saved. Choose a <span className="text-white">yearly</span> Creator or Studio plan:
                  a studio's referral code adds{" "}
                  <span className="font-semibold text-white">
                    {REFEREE_REWARD_MONTHS} months free
                  </span>{" "}
                  ({12 + REFEREE_REWARD_MONTHS} months for the price of 12), and a promo code shows
                  its offer when you apply it.
                  {(isFree || billing !== "yearly") && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isFree) setPlan(studioLive ? "STUDIO" : "CREATOR");
                        setBilling("yearly");
                        setCouponCode((cur) => cur || invitedCode);
                        setCodeResult(null);
                      }}
                      className="mt-3 block rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-white/90"
                    >
                      Use it with a yearly plan
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/10 px-3 py-1 border border-purple-500/20 text-[10px] font-bold text-purple-300 uppercase tracking-wider">
                  <Sparkles className="h-3 w-3" />{" "}
                  {isOneTime ? "Selected plan" : "Selected Workspace Plan"}
                </div>
                <h2 className="text-4xl font-extrabold text-white tracking-tight capitalize">
                  {resolvedPlanName} Plan
                </h2>
                <p className="text-white/50 text-sm">
                  {isFree
                    ? "No card required. Your workspace is ready as soon as you confirm your email."
                    : isOneTime
                      ? `Create your account and design your website — you pay ₹${pricing.finalPrice} once, only when you publish.`
                      : "Complete checkout to instant-onboard and unlock your studio workspace dashboard."}
                </p>
              </div>

              {/* Plan + billing chooser — /signup is self-contained, so pick it here.
                  Changing plan or billing clears any code preview, which was priced for the
                  old selection. One-time event plans have their own flow and no chooser. */}
              {!isOneTime && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {(["FREE", "CREATOR", "STUDIO"] as const).map((p) => {
                      // Studio is "coming soon" until its launch moment: shown, but
                      // not selectable, so no one can check out on it early.
                      const locked = p === "STUDIO" && !studioLive;
                      return (
                        <button
                          key={p}
                          type="button"
                          disabled={locked}
                          title={locked ? "Studio — coming soon" : undefined}
                          onClick={() => {
                            if (locked) return;
                            setPlan(p);
                            setCodeResult(null);
                          }}
                          className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                            plan === p
                              ? "border-[#4A5BE0] bg-[#4A5BE0]/15 text-white"
                              : locked
                                ? "cursor-not-allowed border-white/10 bg-white/[0.02] text-white/30"
                                : "border-white/10 bg-white/[0.02] text-white/50 hover:border-white/20"
                          }`}
                        >
                          {p === "FREE" ? "Free" : p === "CREATOR" ? "Creator" : "Studio"}
                          {locked && (
                            <span className="mt-0.5 block text-[9px] text-white/40">Soon</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {!isFree && (
                    <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.02] p-1">
                      {(["monthly", "yearly"] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            setBilling(b);
                            setCodeResult(null);
                          }}
                          className={`rounded-lg px-3 py-1 text-[11px] font-semibold capitalize transition ${
                            billing === b
                              ? "bg-white/[0.12] text-white"
                              : "text-white/45 hover:text-white/70"
                          }`}
                        >
                          {b === "yearly"
                            ? yearlyDiscountPct > 0
                              ? `Yearly · save ${yearlyDiscountPct}%`
                              : "Yearly"
                            : "Monthly"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Extra storage add-on — a separate purchase, charged in full. Referral and
                  coupon rewards extend the plan term only and never touch storage. */}
              {!isFree && !isOneTime && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-white/40">
                    Extra Storage
                  </label>
                  <select
                    value={storageTierId}
                    onChange={(e) => setStorageTierId(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#141416] px-3 py-2.5 text-sm text-white focus:border-[#4A5BE0] focus:outline-none transition"
                  >
                    <option value="">Plan default (no add-on)</option>
                    {STORAGE_TIERS.filter((t) => t.priceMonthly > 0).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.size} — ₹{storageMonthlyShown(t.priceMonthly, billing)}/mo
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="border-t border-white/5 pt-6 space-y-4">
                <div className="flex justify-between items-baseline text-xs text-white/60">
                  <span>Base Plan ({resolvedPlanName}):</span>
                  <span>
                    ₹{pricing.finalPrice}{" "}
                    {isFree
                      ? "for 14 days"
                      : isOneTime
                        ? "one-time"
                        : `/${billing === "yearly" ? "year" : "mo"}`}
                  </span>
                </div>

                {storageOpt && !isOneTime && (
                  <div className="flex justify-between items-baseline text-xs text-white/60">
                    <span>Extra Storage ({storageOpt.size}):</span>
                    <span>
                      ₹{storagePrice} /{billing === "yearly" ? "year" : "mo"}
                    </span>
                  </div>
                )}

                {/* Referral / influencer code. Paid subscriptions only — a code has nothing
                    to discount on the free trial, and one-time event plans are not part of
                    either programme. */}
                {!isFree && !isOneTime && (
                  <div className="space-y-2">
                    <label className="text-[10px] text-white/40 uppercase tracking-wider">
                      Referral or promo code
                    </label>
                    <div className="flex gap-2">
                      <input
                        value={couponCode}
                        onChange={(e) => {
                          setCouponCode(e.target.value.toUpperCase());
                          setCodeResult(null);
                        }}
                        placeholder="RYZ-AK7M2Q"
                        className="flex-1 min-w-0 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono text-white placeholder:text-white/20 focus:border-purple-500/40 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!couponCode.trim() || codeChecking}
                        title="Check what this code is worth"
                        onClick={async () => {
                          setCodeChecking(true);
                          try {
                            // The server prices it. Whatever comes back is only shown; the
                            // real discount is applied again when the order is created.
                            const res = await checkCode({
                              data: {
                                plan: plan as "CREATOR" | "STUDIO",
                                billing,
                                code: couponCode.trim(),
                              },
                            });
                            setCodeResult(res);
                          } catch {
                            setCodeResult({
                              applied: false,
                              planPrice: pricing.finalPrice,
                              discount: 0,
                              months: 0,
                              kind: null,
                              label: null,
                              reason: null,
                            });
                          } finally {
                            setCodeChecking(false);
                          }
                        }}
                        className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/70 transition hover:border-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {codeChecking ? "Checking…" : "Apply"}
                      </button>
                    </div>

                    {codeResult && (
                      <p
                        className={`text-[11px] ${codeResult.applied ? "text-emerald-300" : "text-amber-300"}`}
                      >
                        {codeResult.applied
                          ? codeResult.months > 0
                            ? `Code applied — ${codeResult.months} extra months free on your subscription.`
                            : `Code applied — ₹${codeResult.discount} off your plan.`
                          : CODE_REJECTION_TEXT[codeResult.reason ?? "default"] ||
                            CODE_REJECTION_TEXT.default}
                      </p>
                    )}

                    {/* Storage is deliberately excluded from every discount. Saying so here
                        avoids a customer expecting the total to drop by more than it does. */}
                    {codeResult?.applied && storageOpt && (
                      <p className="text-[10px] text-white/30">
                        Extra storage is charged at full price.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-between items-baseline border-t border-white/5 pt-3">
                  <span className="text-white/40 text-sm font-semibold">Total Price:</span>
                  <div className="text-right">
                    {pricing.discountAmount > 0 && (
                      <span className="text-xs text-white/30 line-through mr-2">
                        ₹
                        {pricing.originalPrice +
                          (storageOpt && !isOneTime
                            ? billing === "yearly"
                              ? storageOpt.priceMonthly * 12
                              : storageOpt.priceMonthly
                            : 0)}
                      </span>
                    )}
                    <span className="text-2xl font-bold text-white">₹{amount}</span>
                    <span className="text-xs text-white/40">
                      {" "}
                      {isFree
                        ? "for 14 days"
                        : isOneTime
                          ? "one-time"
                          : `/${billing === "yearly" ? "year" : "mo"}`}
                    </span>
                  </div>
                </div>
                {pricing.discountAmount > 0 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-400 font-semibold flex items-center justify-between">
                    {/* Only the founder campaign is a "Founder Discount"; when the offer is off
                        the saving is just the standard annual discount, so label it honestly. */}
                    <span>
                      {(pricing as { founderStatus?: boolean }).founderStatus
                        ? "Founder Discount Applied:"
                        : "Annual Discount Applied:"}
                    </span>
                    <span>- ₹{pricing.discountAmount}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-white/5 pt-6 space-y-3">
                <h4 className="text-xs font-bold text-white/40 uppercase tracking-widest">
                  Included Features:
                </h4>
                <ul className="space-y-2.5">
                  {features.map((feature, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-xs text-white/70">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="text-[10px] text-white/30 pt-6">
              {isFree
                ? "Free for 14 days. No card required, and nothing is charged unless you choose a paid plan."
                : isOneTime
                  ? "Paid once, when you publish. Tax included. Secured by Razorpay. No subscription, nothing renews."
                  : "Tax included. Secured and processed securely via Razorpay. Billed automatically depending on selected cycle."}
            </div>
          </motion.div>

          {/* Right Column: Interactive Registration Form */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-7 rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl space-y-6"
          >
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
                <ShieldCheck className="h-3.5 w-3.5 text-[#737FEA]" />{" "}
                {/* Invitations and the free plan aren't charged here (invitations pay at publish). */}
                {isOneTime || plan === "FREE"
                  ? "Create your account"
                  : "Secure checkout & account creation"}
              </div>
              <Link to="/login" className="text-xs text-[#737FEA] hover:underline">
                Sign in instead →
              </Link>
            </div>

            {/* Gated on VITE_ENABLE_GOOGLE_AUTH — see isGoogleAuthEnabled(). The
                "or create with email" divider below is inside the gate too: on its
                own, with nothing above it, it reads like a missing option. Hidden once
                the email path has started, so the consent boxes never show twice.
                Google skips the email form, so its consent is asked right here and the
                button only appears once the required box is ticked. */}
            {isGoogleAuthEnabled() && otpStage === "idle" && (
              <>
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                  <ConsentCheckboxes
                    purposes={SIGNUP_PURPOSES}
                    value={consent}
                    onChange={setConsent}
                    tone="dark"
                    idPrefix="signup-google"
                    disabled={loading}
                  />
                  {consentGiven ? (
                    <GoogleSignInButton
                      text="signup_with"
                      onSignedIn={onGoogleSignedUp}
                      onError={setError}
                      onBusyChange={setLoading}
                    />
                  ) : (
                    <p className="text-center text-[11px] text-white/40">
                      Tick the required box to sign up with Google.
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[10px] uppercase font-bold text-white/30">
                    or create with email
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
              </>
            )}

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase text-white/40">
                    First Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Jane"
                      disabled={loading}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#4A5BE0] focus:outline-none transition"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase text-white/40">
                    Last Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Doe"
                      disabled={loading}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#4A5BE0] focus:outline-none transition"
                    />
                  </div>
                </div>
              </div>

              {!isOneTime && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase text-white/40">
                    Business Name
                  </label>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                    <input
                      type="text"
                      value={studioName}
                      onChange={(e) => setStudioName(e.target.value)}
                      placeholder="Epic Frames Photography"
                      disabled={loading}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#4A5BE0] focus:outline-none transition"
                    />
                  </div>
                </div>
              )}

              {/* Onboarding, folded in: business type at signup, so there is no separate
                  onboarding step after. Only the verticals with a working workspace. */}
              {!isOneTime && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase text-white/40">
                    Business Type
                  </label>
                  <select
                    value={businessType}
                    onChange={(e) =>
                      setBusinessType(e.target.value as "photography" | "planner" | "videography")
                    }
                    disabled={loading}
                    className="w-full rounded-xl border border-white/10 bg-[#141416] py-2.5 px-3 text-sm text-white focus:border-[#4A5BE0] focus:outline-none transition"
                  >
                    <option value="photography">Photography Studio</option>
                    <option value="planner">Wedding Planner</option>
                    <option value="videography">Videography Studio</option>
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase text-white/40">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jane@example.com"
                    // Locked once a code is in flight: the code went to the
                    // address as it read at that moment, and letting it drift
                    // afterwards only produces "wrong code" for a code that was
                    // never wrong.
                    disabled={loading || otpStage !== "idle"}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#4A5BE0] focus:outline-none transition disabled:opacity-60"
                  />
                </div>
              </div>

              {/* The verification gate. Idle → ask for a code; sent → take the
                  code; verified → a receipt, and the submit button appears. */}
              {otpStage === "idle" && (
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={otpBusy || loading || !EMAIL_RE.test(normalizedEmail)}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#4A5BE0]/40 bg-[#4A5BE0]/10 py-3 text-xs font-bold text-[#9aa6f5] hover:bg-[#4A5BE0]/20 transition disabled:opacity-40 disabled:hover:bg-[#4A5BE0]/10"
                >
                  {otpBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#9aa6f5]" />
                      <span>Sending verification code...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-3.5 w-3.5" /> Send verification code
                    </>
                  )}
                </button>
              )}

              {otpStage === "sent" && (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase text-white/40">
                      Verification Code
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <KeyRound className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={8}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                          placeholder="Code"
                          disabled={otpBusy}
                          className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm tracking-[0.4em] text-white placeholder-white/20 focus:border-[#4A5BE0] focus:outline-none transition"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleVerifyCode}
                        disabled={otpBusy || otpCode.length < 6 || otpCode.length > 8}
                        className="rounded-xl bg-[#4A5BE0] px-5 text-xs font-bold text-white hover:bg-[#4669eb] transition disabled:opacity-40"
                      >
                        {otpBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
                      </button>
                    </div>
                  </div>

                  {otpNotice && <p className="text-[11px] text-white/50">{otpNotice}</p>}

                  <div className="flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={handleSendCode}
                      disabled={otpBusy || otpCooldown > 0}
                      className="text-[#737FEA] hover:underline disabled:text-white/30 disabled:no-underline"
                    >
                      {otpCooldown > 0 ? `Resend code in ${otpCooldown}s` : "Resend code"}
                    </button>
                    <button
                      type="button"
                      onClick={handleUseDifferentEmail}
                      disabled={otpBusy}
                      className="text-white/40 hover:text-white/70 transition"
                    >
                      Use a different email
                    </button>
                  </div>
                </div>
              )}

              {otpStage === "verified" && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-300">
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4" />
                    {verifiedEmail} verified
                  </span>
                  <button
                    type="button"
                    onClick={handleUseDifferentEmail}
                    disabled={loading}
                    className="text-emerald-300/60 hover:text-emerald-200 transition disabled:opacity-40"
                  >
                    Change
                  </button>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase text-white/40">
                  Account Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    disabled={loading}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#4A5BE0] focus:outline-none transition"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-300">
                  {error}
                </div>
              )}

              {/* Only rendered once the address is proven. Until then the
                  verification block above is the primary action, so there is
                  never a moment with nothing to click — and never a moment
                  where an unverified address can start a payment. */}
              {/* Sits directly above the submit button: the last thing read before
                  the account is created, and the thing that unlocks it. */}
              {emailVerified && (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                  <ConsentCheckboxes
                    purposes={SIGNUP_PURPOSES}
                    value={consent}
                    onChange={setConsent}
                    tone="dark"
                    idPrefix="signup"
                    disabled={loading}
                  />
                  <ConsentFootnote tone="dark" />
                </div>
              )}

              {emailVerified ? (
                <button
                  type="submit"
                  disabled={loading || !consentGiven}
                  className="w-full rounded-xl bg-[#4A5BE0] hover:bg-[#4669eb] text-white py-3.5 text-xs font-bold shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : (
                    <>
                      {isFree
                        ? "Start 14-Day Free Trial"
                        : isOneTime
                          ? "Create account & start designing"
                          : `Pay ₹${amount} & Launch Workspace`}
                    </>
                  )}
                </button>
              ) : (
                <p className="text-center text-[11px] text-white/35">
                  Verify your email address to continue.
                </p>
              )}
            </form>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
