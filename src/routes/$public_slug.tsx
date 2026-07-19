import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPublicInvitation } from "@/lib/invitation.functions";
import { Heart, Calendar, MapPin, Clock, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/$public_slug")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.public_slug} — Wedding Invitation | Ryzion` },
      {
        name: "description",
        content: `View the wedding invitation for ${params.public_slug} — powered by Ryzion.`,
      },
      {
        property: "og:title",
        content: `${params.public_slug} — Wedding Invitation`,
      },
      {
        property: "og:description",
        content: `View the wedding invitation for ${params.public_slug} — powered by Ryzion.`,
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "index, follow" },
    ],
  }),
  component: PublicWeddingPage,
});

type InvitationAccount = {
  id: string;
  bride_name: string;
  groom_name: string;
  event_date: string;
  slug: string;
  status: string;
  payment_status: string;
  selected_plan: string | null;
  public_slug: string | null;
  website_name: string | null;
  slug_status: string | null;
  published_at: string | null;
};

function PublicWeddingPage() {
  const { public_slug } = Route.useParams();
  const fetchInvitation = useServerFn(getPublicInvitation);

  const { data: rawAccount, isLoading, error } = useQuery({
    queryKey: ["public-invitation", public_slug],
    queryFn: () => fetchInvitation({ data: { slug: public_slug } }),
  });

  const account = rawAccount as InvitationAccount | null;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b]">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <Heart className="h-10 w-10 text-rose-400 animate-bounce" />
          <p className="text-sm text-white/40">Loading wedding invitation…</p>
        </div>
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <h1 className="text-6xl font-bold text-white/10">404</h1>
          <h2 className="mt-4 text-xl font-semibold text-white">
            Wedding Not Found
          </h2>
          <p className="mt-2 text-sm text-white/40">
            This wedding invitation page doesn't exist or hasn't been published
            yet.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
            >
              Go to Ryzion <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // If not published and not paid — show draft notice
  const isPublished = account.status === "published";
  const isPaid = account.payment_status === "paid";

  if (!isPublished && !isPaid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <Heart className="h-8 w-8 text-rose-400/40 mx-auto" />
          <h2 className="mt-4 text-xl font-semibold text-white">
            Coming Soon
          </h2>
          <p className="mt-2 text-sm text-white/40">
            This wedding website is currently being designed and will be live
            soon!
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-white/5"
            >
              Visit Ryzion
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Format event date
  const eventDateFormatted = account.event_date
    ? new Date(account.event_date + "T00:00:00").toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  // Countdown
  const now = Date.now();
  const target = account.event_date
    ? new Date(account.event_date + "T00:00:00").getTime()
    : 0;
  const diff = Math.max(0, target - now);
  const days = Math.floor(diff / 86400000);

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white">
      {/* Hero Section */}
      <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 text-center">
        {/* Background decorative elements */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-b from-rose-500/5 via-transparent to-transparent" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-[600px] w-[600px] rounded-full bg-rose-500/5 blur-[120px]" />
        </div>

        <div className="relative z-10 flex flex-col items-center">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-rose-500/20 bg-rose-500/10 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-widest text-rose-300">
            <Heart className="h-3 w-3 fill-rose-400 text-rose-400" />
            We're Getting Married
          </span>

          <h1 className="font-serif text-5xl leading-tight tracking-tight sm:text-7xl md:text-8xl">
            {account.bride_name}
            <span className="mx-3 text-rose-400/60 font-light">&</span>
            {account.groom_name}
          </h1>

          <div className="mt-8 h-px w-32 bg-gradient-to-r from-transparent via-rose-500/40 to-transparent" />

          {eventDateFormatted && (
            <p className="mt-6 flex items-center gap-2 text-lg text-white/60">
              <Calendar className="h-5 w-5 text-rose-400/60" />
              {eventDateFormatted}
            </p>
          )}

          {days > 0 && (
            <div className="mt-8 inline-flex items-center gap-1.5 rounded-2xl border border-white/5 bg-white/[0.02] px-6 py-3">
              <span className="text-3xl font-bold tabular-nums text-rose-400">
                {days}
              </span>
              <span className="text-xs uppercase tracking-widest text-white/40">
                days to go
              </span>
            </div>
          )}
        </div>

        {/* Scroll indicator */}
        <div className="absolute bottom-8 flex flex-col items-center gap-2 text-white/20 animate-bounce">
          <span className="text-[10px] uppercase tracking-widest">Scroll</span>
          <div className="h-6 w-px bg-gradient-to-b from-white/20 to-transparent" />
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/5 py-8 text-center">
        <p className="text-[11px] text-white/30">
          Powered by{" "}
          <a
            href="/"
            className="text-rose-400/50 hover:text-rose-400 transition"
          >
            Ryzion
          </a>
        </p>
      </footer>
    </div>
  );
}
