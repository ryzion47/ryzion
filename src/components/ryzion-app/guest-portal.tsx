import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Heart,
  MapPin,
  Calendar,
  Users,
  Check,
  X,
  Clock,
  Camera,
  Music2,
  Sparkles,
  Utensils,
  Gift,
  Loader2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function GuestPortalPage() {
  const [invite, setInvite] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from("wedding_invites")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data && data[0]) {
          setInvite(data[0]);
        }
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-amber-50 via-rose-50 to-orange-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
      </div>
    );
  }

  const coupleA = invite?.couple_a ?? "Aarav";
  const coupleB = invite?.couple_b ?? "Sneha";
  const venueName = invite?.venue ?? "ITC Grand Chola";
  const weddingDateStr = invite?.wedding_date
    ? new Date(invite.wedding_date).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "Dec 14";
  const weekdayStr = invite?.wedding_date
    ? new Date(invite.wedding_date).toLocaleDateString("en-US", { weekday: "long" })
    : "Sunday";

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-rose-50 to-orange-50 text-stone-900 antialiased">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 -left-40 h-[500px] w-[500px] rounded-full bg-rose-200/50 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-[600px] w-[600px] rounded-full bg-amber-200/60 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-3xl px-6 py-12">
        <div className="mb-6 flex items-center justify-between text-xs text-stone-500">
          <span className="inline-flex items-center gap-1.5">
            <Heart className="h-3 w-3 fill-rose-400 text-rose-400" />
            {coupleA} & {coupleB}
          </span>
          <span>Welcome 🌸</span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="overflow-hidden rounded-[32px] border border-white/60 bg-white/70 p-10 text-center shadow-xl backdrop-blur-xl"
        >
          <div className="text-[11px] tracking-[0.4em] text-stone-500">WITH GREAT JOY</div>
          <h1
            className="mt-3 text-6xl leading-[0.95] tracking-tight"
            style={{ fontFamily: "'Instrument Serif', serif" }}
          >
            {coupleA}
            <br />
            <span className="italic text-stone-500">&</span>
            <br />
            {coupleB}
          </h1>
          <p className="mx-auto mt-6 max-w-md text-sm leading-relaxed text-stone-600">
            request the honor of your presence as they begin their forever, on {weekdayStr}, the{" "}
            {invite?.wedding_date
              ? new Date(invite.wedding_date).toLocaleDateString("en-US", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })
              : "fourteenth of December, two thousand twenty-six"}
            .
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-2xl border border-white/60 bg-white/60 p-3 backdrop-blur">
              <Calendar className="mx-auto mb-1 h-4 w-4 text-rose-500" />
              <div className="font-medium">{weddingDateStr}</div>
              <div className="text-[10px] text-stone-500">{weekdayStr}</div>
            </div>
            <div className="rounded-2xl border border-white/60 bg-white/60 p-3 backdrop-blur">
              <MapPin className="mx-auto mb-1 h-4 w-4 text-rose-500" />
              <div className="font-medium truncate">{venueName.split(",")[0]}</div>
              <div className="text-[10px] text-stone-500 truncate">{venueName}</div>
            </div>
            <div className="rounded-2xl border border-white/60 bg-white/60 p-3 backdrop-blur">
              <Users className="mx-auto mb-1 h-4 w-4 text-rose-500" />
              <div className="font-medium">Bride's Side</div>
              <div className="text-[10px] text-stone-500">Table 12</div>
            </div>
          </div>
        </motion.div>

        <div className="mt-6 rounded-3xl border border-white/60 bg-white/70 p-6 backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Will you be joining us?</h2>
            <span className="text-[11px] text-stone-500">RSVP by Nov 15</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-3 text-sm font-medium text-white shadow-lg shadow-emerald-500/30">
              <Check className="h-4 w-4" />
              Yes, joyfully
            </button>
            <button className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-300 bg-white py-3 text-sm">
              <Clock className="h-4 w-4" />
              Maybe
            </button>
            <button className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-300 bg-white py-3 text-sm">
              <X className="h-4 w-4" />
              Regretfully no
            </button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="rounded-xl border border-stone-200 bg-white/60 p-3">
              <div className="text-[11px] text-stone-500">Guests attending</div>
              <input
                defaultValue={2}
                className="mt-1 w-full bg-transparent text-lg font-medium outline-none"
              />
            </label>
            <label className="rounded-xl border border-stone-200 bg-white/60 p-3">
              <div className="text-[11px] text-stone-500">Meal preference</div>
              <select className="mt-1 w-full bg-transparent text-sm outline-none">
                <option>Vegetarian</option>
                <option>Jain</option>
                <option>Non-veg</option>
              </select>
            </label>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: Calendar,
              title: "Events",
              body: "Haldi · Sangeet · Wedding · Reception",
              tint: "text-amber-600",
            },
            {
              icon: MapPin,
              title: "Travel & stay",
              body: "Shuttles from Chennai Airport · Suggested hotels",
              tint: "text-emerald-600",
            },
            {
              icon: Utensils,
              title: "Menu",
              body: "Chettinad specials · Live pasta · Kulfi bar",
              tint: "text-rose-600",
            },
            {
              icon: Gift,
              title: "Blessings",
              body: "In lieu of gifts, contribute to their honeymoon fund",
              tint: "text-violet-600",
            },
          ].map((c) => (
            <div
              key={c.title}
              className="rounded-2xl border border-white/60 bg-white/70 p-5 backdrop-blur-xl"
            >
              <c.icon className={`h-4 w-4 ${c.tint}`} />
              <div className="mt-2 text-sm font-medium">{c.title}</div>
              <div className="mt-1 text-xs text-stone-600">{c.body}</div>
              <button className="mt-3 text-[11px] font-medium text-stone-900 underline">
                Explore →
              </button>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            ["from-rose-300 to-orange-300", Camera],
            ["from-violet-300 to-indigo-400", Music2],
            ["from-emerald-300 to-teal-400", Sparkles],
          ].map(([g, I]: any, i) => (
            <div
              key={i}
              className={`relative aspect-[4/5] overflow-hidden rounded-3xl bg-gradient-to-br ${g}`}
            >
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.5),transparent_60%)]" />
              <I className="absolute bottom-4 left-4 h-5 w-5 text-white drop-shadow" />
            </div>
          ))}
        </div>

        <div className="mt-8 text-center text-[11px] text-stone-500">
          Powered by Ryzion OS · Made with love in India
        </div>
      </div>
    </div>
  );
}
