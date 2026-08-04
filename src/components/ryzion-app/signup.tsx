import { useState } from "react";
import { motion } from "motion/react";
import { Sparkles, ShieldCheck, Mail, Lock, User, Briefcase, CheckCircle2 } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { resolvePromotion } from "@/lib/promotion";
import { createStudioSignupOrder, completeStudioSignup } from "@/lib/auth.functions";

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
  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const selectedPlan = searchParams.get("plan") || "STUDIO";
  const billingCycle = searchParams.get("billing") || "yearly";

  const plan = (selectedPlan.toUpperCase() === "CREATOR" ? "CREATOR" : "STUDIO") as "CREATOR" | "STUDIO";
  const billing = (billingCycle.toLowerCase() === "monthly" ? "monthly" : "yearly") as "monthly" | "yearly";

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [studioName, setStudioName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createOrder = useServerFn(createStudioSignupOrder);
  const completeSignup = useServerFn(completeStudioSignup);
  const navigate = useNavigate();

  // Resolve Pricing using dynamic Promotion engine
  const pricing = resolvePromotion(plan.toLowerCase(), billing);
  const amount = pricing.finalPrice;

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!firstName.trim() || !lastName.trim() || !email.trim() || !password.trim() || !studioName.trim()) {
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
        },
      });

      const options = {
        key: order.razorpayKeyId,
        amount: Math.round(order.amount * 100),
        currency: "INR",
        name: "Ryzion Event OS",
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
                },
              },
            });

            // Auto-login
            const { error: signInErr } = await supabase.auth.signInWithPassword({
              email: email.trim().toLowerCase(),
              password: password,
            });

            if (signInErr) {
              toast.success("Registration completed! Please sign in.");
              navigate({ to: "/login" });
            } else {
              toast.success("Workspace created successfully! Welcome to Ryzion.");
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
        theme: {
          color: "#5B7FFF",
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

  const features = plan === "STUDIO" 
    ? [
        "Up to 10 team seats",
        "Unlimited clients & events",
        "Client CRM & Portals",
        "Wedding Website Builder & RSVPs",
        "Client Gallery Delivery system",
        "Universal Planning Calendar",
        "Staff Roles & Permissions",
        "Dedicated AI Assistant",
      ]
    : [
        "Up to 3 team seats",
        "Up to 100 clients & 25 events",
        "Standard Client Portals",
        "Basic Wedding Website templates",
        "Universal Planning Calendar",
        "Standard invoicing",
      ];

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30 py-12 relative overflow-hidden flex items-center justify-center">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.08),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.07),transparent)]" />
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
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-black">
                  R
                </span>
                <span className="font-semibold text-white">Ryzion</span>
                <span className="text-white/40">· Event OS</span>
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/10 px-3 py-1 border border-purple-500/20 text-[10px] font-bold text-purple-300 uppercase tracking-wider">
                  <Sparkles className="h-3 w-3" /> Selected Workspace Plan
                </div>
                <h2 className="text-4xl font-extrabold text-white tracking-tight capitalize">
                  {plan.toLowerCase()} Plan
                </h2>
                <p className="text-white/50 text-sm">
                  Complete checkout to instant-onboard and unlock your studio workspace dashboard.
                </p>
              </div>

              <div className="border-t border-white/5 pt-6 space-y-4">
                <div className="flex justify-between items-baseline">
                  <span className="text-white/40 text-sm">Price:</span>
                  <div className="text-right">
                    {pricing.discountAmount > 0 && (
                      <span className="text-xs text-white/30 line-through mr-2">
                        ₹{pricing.originalPrice}
                      </span>
                    )}
                    <span className="text-2xl font-bold text-white">₹{amount}</span>
                    <span className="text-xs text-white/40">/{billing === "yearly" ? "year" : "mo"}</span>
                  </div>
                </div>
                {pricing.discountAmount > 0 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-400 font-semibold flex items-center justify-between">
                    <span>Discount Applied:</span>
                    <span>- ₹{pricing.discountAmount}</span>
                  </div>
                )}
              </div>

              <div className="border-t border-white/5 pt-6 space-y-3">
                <h4 className="text-xs font-bold text-white/40 uppercase tracking-widest">Included Features:</h4>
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
              Tax included. Secured and processed securely via Razorpay. Billed automatically depending on selected cycle.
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
                <ShieldCheck className="h-3.5 w-3.5 text-[#5B7FFF]" /> Secure Checkout & Account Creation
              </div>
              <Link to="/login" className="text-xs text-[#5B7FFF] hover:underline">
                Sign in instead →
              </Link>
            </div>

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase text-white/40">First Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Jane"
                      disabled={loading}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#5B7FFF] focus:outline-none transition"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold uppercase text-white/40">Last Name</label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Doe"
                      disabled={loading}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#5B7FFF] focus:outline-none transition"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase text-white/40">Studio / Business Name</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                  <input
                    type="text"
                    value={studioName}
                    onChange={(e) => setStudioName(e.target.value)}
                    placeholder="Epic Frames Photography"
                    disabled={loading}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#5B7FFF] focus:outline-none transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase text-white/40">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jane@example.com"
                    disabled={loading}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#5B7FFF] focus:outline-none transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-bold uppercase text-white/40">Account Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-white/30" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    disabled={loading}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 pl-10 pr-4 text-sm text-white placeholder-white/20 focus:border-[#5B7FFF] focus:outline-none transition"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3.5 text-xs text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#5B7FFF] hover:bg-[#4669eb] text-white py-3.5 text-xs font-bold shadow-lg transition-all flex items-center justify-center gap-2"
              >
                {loading ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <>Pay ₹{amount} & Launch Workspace</>
                )}
              </button>
            </form>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
