import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo, useRef, type CSSProperties } from "react";
import { toast } from "sonner";
import {
  Heart,
  Loader2,
  CheckCircle,
  FileText,
  IndianRupee,
  MessageSquare,
  Send,
  CreditCard,
  Check,
  Copy,
  Download,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Calendar,
  Sparkles,
} from "lucide-react";
import {
  getPublicProposal,
  getPublicProposalPreview,
  addProposalComment,
  confirmProposalBooking,
} from "@/lib/proposals.functions";
import { isProposalExpired } from "@/lib/proposal-rules";
import { formatDisplayDate } from "@/lib/format-date";

/**
 * This public page renders outside the studio app's `.op-scope`, so the --op-brand tokens its
 * buttons use were undefined and "Accept Proposal & Sign" had no background at all (QA 26 Dec,
 * ISSUE-077). The page is always dark, so it takes the dark-surface brand values from styles.css.
 */
const PROPOSAL_BRAND_VARS = {
  "--op-brand": "oklch(0.6373 0.1592 276.1)",
  "--op-brand-2": "oklch(0.6499 0.1805 302.9)",
  "--op-brand-ink": "oklch(0.98 0 0)",
  "--op-brand-soft": "oklch(0.6373 0.1592 276.1 / 0.14)",
  "--op-line": "oklch(1 0 0 / 0.06)",
  "--op-line-strong": "oklch(1 0 0 / 0.12)",
} as CSSProperties;

export const Route = createFileRoute("/$studio_slug/proposal/$public_token")({
  // The link preview (studio, proposal title) is read from the server-rendered head, so it is
  // loaded before render. The tab and the card used to show the URL slug and the generic
  // Ryzion OS card (QA 24 Dec run 2, ISSUE-037). A failure only costs the card.
  loader: async ({ params }) => {
    const preview = await getPublicProposalPreview({ data: { token: params.public_token } }).catch(
      () => null,
    );
    return { preview };
  },
  head: ({ loaderData }) => {
    const p = loaderData?.preview ?? null;
    const studio = p?.studioName?.trim() || null;
    const title = p?.title?.trim() || "Proposal";
    const description = [
      p?.clientName ? `Prepared for ${p.clientName.trim()}` : null,
      studio ? `by ${studio}` : null,
    ]
      .filter(Boolean)
      .join(" ");
    const desc = description || "Review the proposal, request changes, or accept and sign.";
    return {
      meta: [
        { title: studio ? `${title} · ${studio}` : title },
        { name: "description", content: desc },
        { name: "robots", content: "noindex, nofollow" },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:site_name", content: studio ?? "Ryzion OS" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: desc },
      ],
    };
  },
  component: PublicProposalPage,
});

type Proposal = {
  id: string;
  lead_id: string;
  parent_id: string | null;
  version: number;
  is_current: boolean;
  public_token: string;
  title: string;
  company_name: string | null;
  company_address: string | null;
  company_gstin: string | null;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  items: any[];
  milestones: any[];
  gst_enabled: boolean;
  gst_rate: number;
  subtotal: number;
  gst_amount: number;
  total_amount: number;
  notes: string | null;
  terms_conditions: string | null;
  valid_until: string | null;
  status:
    | "draft"
    | "sent"
    | "viewed"
    | "customer_commented"
    | "accepted"
    | "rejected"
    | "expired"
    | "converted";
  created_at: string;
  crm_leads?: {
    id: string;
    couple_name: string;
    wedding_date: string | null;
    city: string | null;
    event_type: string | null;
  } | null;
  organizations?: {
    name: string;
    slug: string;
  } | null;
};

type Comment = {
  id: string;
  author_role: "studio" | "client";
  content: string;
  created_at: string;
};

function PublicProposalPage() {
  const { studio_slug, public_token } = Route.useParams();
  const getProposalFn = useServerFn(getPublicProposal);
  const addCommentFn = useServerFn(addProposalComment);
  const confirmBookingFn = useServerFn(confirmProposalBooking);
  const qc = useQueryClient();

  // Queries
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-proposal", public_token],
    queryFn: () => getProposalFn({ data: { token: public_token } }),
  });

  const proposal = (data as any)?.proposal as Proposal | null;
  const comments = ((data as any)?.comments ?? []) as Comment[];

  // Mutations
  const commentMut = useMutation({
    mutationFn: (content: string) =>
      addCommentFn({ data: { token: public_token, content, authorRole: "client" } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["public-proposal", public_token] });
      toast.success(`Sent. ${proposal?.organizations?.name || "The studio"} has been notified.`);
      setCommentText("");
    },
    onError: (err) => toast.error(err.message),
  });

  const bookingMut = useMutation({
    mutationFn: (signature: string) =>
      confirmBookingFn({ data: { token: public_token, signatureName: signature } }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["public-proposal", public_token] });
      setCredentials(res as any);
      setBookingStep("confirmed");
      // From the studio the client booked, not from us (QA 25 Dec, ISSUE-056).
      toast.success(
        res?.studioName ? `You're booked with ${res.studioName}!` : "Your booking is confirmed!",
      );
    },
    onError: (err) => toast.error(err.message),
  });

  // State Management
  const [commentText, setCommentText] = useState("");
  const [bookingStep, setBookingStep] = useState<"review" | "sign" | "confirmed">("review");
  const [signatureName, setSignatureName] = useState("");
  const [credentials, setCredentials] = useState<{
    email: string;
    tempPassword?: string;
    studioName?: string | null;
    advance?: { label: string; amount: number } | null;
  } | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);

  // A signed proposal is locked; a draft or a replaced version can't be signed (ISSUE-036/040).
  const isSigned = !!proposal && (proposal.status === "accepted" || !!(proposal as any).signed_at);
  // Past its Valid Until day a proposal can't be signed; the server refuses too (ISSUE-055).
  const isExpired = !!proposal && !isSigned && isProposalExpired(proposal.valid_until);
  const canSign =
    !!proposal && proposal.is_current !== false && proposal.status !== "draft" && !isExpired;
  const studioName = proposal?.organizations?.name || proposal?.company_name || "the studio";

  const bookingAdvanceMilestone = useMemo(() => {
    if (!proposal || !proposal.milestones || proposal.milestones.length === 0) return null;
    return proposal.milestones[0];
  }, [proposal]);

  const handleSendComment = (e: React.FormEvent) => {
    e.preventDefault();
    // An empty request used to do nothing at all (ISSUE-054).
    if (!commentText.trim()) {
      setCommentError("Write what you'd like changed, then send it.");
      return;
    }
    setCommentError(null);
    commentMut.mutate(commentText.trim());
  };

  const handleVerifySignature = () => {
    if (!signatureName.trim()) {
      toast.error("Please sign the proposal to proceed");
      return;
    }
    bookingMut.mutate(signatureName);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b]">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 text-white/30 animate-spin" />
          <p className="text-sm text-white/40">Loading proposal details…</p>
        </div>
      </div>
    );
  }

  if (error || !proposal) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0b] px-4">
        <div className="max-w-md text-center">
          <h1 className="text-6xl font-bold text-white/10">404</h1>
          <h2 className="mt-4 text-xl font-semibold text-white">Proposal Not Found</h2>
          <p className="mt-2 text-sm text-white/40">
            This proposal has expired, been revoked, or is otherwise invalid.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-white/90"
            >
              Go to Ryzion OS <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-[#060608] text-white selection:bg-[color:var(--op-brand)]/30 selection:text-white"
      style={PROPOSAL_BRAND_VARS}
    >
      {/* Navbar header */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#060608]/75 backdrop-blur-xl py-4 px-6 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#a3b8ff]" />
          <span className="text-[15px] font-bold tracking-tight">
            {proposal.organizations?.name || "Ryzion OS Workspace"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => window.print()}
            className="h-8 rounded-lg bg-white/5 hover:bg-white/10 text-white/80 text-[11.5px] px-3 flex items-center gap-1.5 transition"
          >
            <Download className="h-3.5 w-3.5" /> PDF
          </button>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: The Proposal Content (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-8 shadow-2xl relative overflow-hidden">
            {/* Background Accent */}
            <div className="absolute top-0 right-0 h-40 w-40 bg-gradient-to-bl from-[var(--op-brand)]/10 via-transparent to-transparent pointer-events-none" />

            {/* Proposal Heading */}
            <div className="flex justify-between items-start gap-4 flex-wrap border-b border-white/10 pb-8 mb-8">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-[var(--op-brand)]">
                  COMMERCIAL PROPOSAL
                </p>
                <h1 className="mt-2 text-[26px] font-bold text-white leading-tight tracking-tight">
                  {proposal.title}
                </h1>
                <p className="text-[13px] text-white/50 mt-1">
                  Version {proposal.version}
                  {isSigned ? " · Signed" : ""}
                  {!isSigned && proposal.valid_until
                    ? ` · ${isExpired ? "Expired" : "Valid until"} ${formatDisplayDate(proposal.valid_until)}`
                    : ""}
                </p>
              </div>
              <div className="text-right">
                <h4 className="text-[18px] font-bold text-white">{proposal.company_name}</h4>
                <p className="text-[11px] text-white/40 mt-1 max-w-[200px] leading-relaxed">
                  {proposal.company_address}
                </p>
                {proposal.company_gstin && (
                  <p className="text-[10px] text-white/30 mt-0.5">
                    GSTIN: {proposal.company_gstin}
                  </p>
                )}
              </div>
            </div>

            {/* Client Info Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8 bg-white/[0.01] border border-white/5 rounded-xl p-4">
              <div>
                <span className="text-[9.5px] uppercase tracking-wider text-white/40 block">
                  PREPARED FOR CLIENT
                </span>
                <h5 className="text-[13.5px] font-bold text-white mt-1">{proposal.client_name}</h5>
                <p className="text-[11.5px] text-white/50 mt-0.5">{proposal.client_email}</p>
                {proposal.client_phone && (
                  <p className="text-[11.5px] text-white/50">{proposal.client_phone}</p>
                )}
              </div>
              <div>
                <span className="text-[9.5px] uppercase tracking-wider text-white/40 block">
                  EVENT SCHEDULE SUMMARY
                </span>
                {proposal.crm_leads?.wedding_date ? (
                  <>
                    <h5 className="text-[13.5px] font-bold text-white mt-1">
                      {new Date(proposal.crm_leads.wedding_date).toLocaleDateString(undefined, {
                        weekday: "long",
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </h5>
                    <p className="text-[11.5px] text-white/50 mt-0.5">
                      {proposal.crm_leads.city || "Venue Location"} ·{" "}
                      {proposal.crm_leads.event_type || "Wedding Event"}
                    </p>
                  </>
                ) : (
                  <p className="text-[12.5px] text-white/40 mt-1">No event date initialized yet.</p>
                )}
              </div>
            </div>

            {/* Proposal Line Items */}
            <div className="space-y-3 mb-8">
              <span className="text-[10px] uppercase tracking-widest text-white/40">
                ITEMIZED CHARGES & PLANS
              </span>
              <div className="border border-white/5 rounded-xl overflow-hidden bg-white/[0.01]">
                {proposal.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex justify-between items-center gap-4 px-4 py-3 border-b border-white/5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      {/* Wraps on a phone: the client needs to read what they are paying for. */}
                      <p className="text-[13px] text-white/90 font-medium break-words">
                        {item.description}
                      </p>
                      <p className="text-[11px] text-white/40 mt-0.5">
                        {item.quantity} {item.unit} @ ₹{item.rate.toLocaleString("en-IN")}
                      </p>
                    </div>
                    <span className="text-[13px] text-white font-mono tabular-nums font-semibold">
                      ₹{(item.rate * item.quantity).toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Summary Block */}
            <div className="bg-white/[0.015] border border-white/5 rounded-xl p-5 space-y-2 mb-8">
              <div className="flex justify-between text-[13px] text-white/50">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  ₹{proposal.subtotal.toLocaleString("en-IN")}
                </span>
              </div>
              {proposal.gst_enabled && (
                <div className="flex justify-between text-[13px] text-white/50">
                  <span>GST ({Number(proposal.gst_rate ?? 18)}% output)</span>
                  <span className="font-mono tabular-nums">
                    ₹{proposal.gst_amount.toLocaleString("en-IN")}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[16px] font-bold text-white pt-2 border-t border-white/5">
                <span>Total Amount Due</span>
                <span className="font-mono text-[#a3b8ff] tabular-nums">
                  ₹{proposal.total_amount.toLocaleString("en-IN")}
                </span>
              </div>
            </div>

            {/* Milestones Split schedule */}
            <div className="space-y-3 mb-8 border-t border-white/10 pt-6">
              <span className="text-[10px] uppercase tracking-widest text-white/40">
                PROPOSED PAYMENT SCHEDULE
              </span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {proposal.milestones.map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-white/5 bg-white/[0.01] p-3 text-center"
                  >
                    <span className="text-[10px] text-white/40 block uppercase tracking-wider">
                      {m.name} ({m.pct}%)
                    </span>
                    <span className="text-[14px] font-bold text-white font-mono mt-1 block">
                      ₹{Number(m.amount || 0).toLocaleString("en-IN")}
                    </span>
                    {m.paid && (
                      <span className="mt-1 inline-block text-[10px] font-semibold text-emerald-400">
                        Paid{m.paid_at ? ` · ${formatDisplayDate(m.paid_at)}` : ""}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Notes & Terms */}
            {(proposal.notes || proposal.terms_conditions) && (
              <div className="space-y-4 border-t border-white/10 pt-6">
                {proposal.notes && (
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-white/40 block">
                      Special Notes
                    </span>
                    <p className="text-[12px] text-white/50 leading-relaxed mt-1">
                      {proposal.notes}
                    </p>
                  </div>
                )}
                {proposal.terms_conditions && (
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-white/40 block">
                      Terms & Conditions
                    </span>
                    <p className="text-[11.5px] text-white/40 leading-relaxed mt-1 whitespace-pre-line font-light">
                      {proposal.terms_conditions}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Negotiate Comments Drawer */}
          <div className="rounded-2xl border border-white/5 bg-white/[0.01] p-6 shadow-xl space-y-4">
            <h3 className="text-[14px] font-semibold text-white flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-white/40" />{" "}
              {isSigned ? "Comments" : "Request Revisions / Comments"}
            </h3>

            {/* Comments List */}
            {comments.length > 0 && (
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className={`p-3 rounded-lg border max-w-[85%] ${
                      c.author_role === "client"
                        ? "border-blue-500/10 bg-blue-500/5 ml-auto text-right"
                        : "border-white/5 bg-white/5 mr-auto text-left"
                    }`}
                  >
                    <span className="text-[9.5px] text-white/30 block mb-1">
                      {c.author_role === "client" ? "You (Client)" : "Studio staff"} ·{" "}
                      {new Date(c.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <p className="text-[12.5px] text-white/80 leading-snug">{c.content}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Once signed, changes go through the studio as a new version (ISSUE-040). */}
            {isSigned ? (
              <p className="text-[12px] text-white/45">
                This proposal is signed. For any change, contact{" "}
                {proposal.organizations?.name || proposal.company_name || "the studio"}.
              </p>
            ) : (
              <form onSubmit={handleSendComment} className="flex flex-wrap gap-2">
                <input
                  value={commentText}
                  onChange={(e) => {
                    setCommentText(e.target.value);
                    if (commentError) setCommentError(null);
                  }}
                  placeholder="Type changes requested or comments for the studio…"
                  aria-label="Changes or comments for the studio"
                  aria-invalid={!!commentError}
                  aria-describedby={commentError ? "comment-error" : undefined}
                  maxLength={4000}
                  className="h-9 min-w-0 flex-1 rounded-lg bg-white/[0.03] border border-white/10 text-[12.5px] text-white px-3 outline-none focus:border-white/20 aria-[invalid=true]:border-rose-500/60"
                />
                <button
                  type="submit"
                  disabled={commentMut.isPending}
                  className="h-9 px-4 rounded-lg bg-white/10 text-white text-[12px] font-semibold flex items-center justify-center gap-1 transition hover:bg-white/15"
                >
                  {commentMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3 w-3" />
                  )}{" "}
                  Request Revision
                </button>
                {commentError && (
                  <p id="comment-error" role="alert" className="w-full text-[11.5px] text-rose-400">
                    {commentError}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Right Column: Checkout & Booking Actions Panel (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl border border-[var(--op-line-strong)] bg-black/40 backdrop-blur-xl p-6 shadow-2xl sticky top-24">
            {/* "confirmed" first: signing refetches the proposal, which then reads as signed, and the
                plain signed card below used to replace the next-steps panel the moment it appeared
                (QA 26 Dec, ISSUE-079). */}
            {isSigned && bookingStep !== "confirmed" ? (
              <div className="text-center py-6 space-y-3">
                <CheckCircle className="h-12 w-12 text-emerald-400 mx-auto" />
                <h3 className="text-[16px] font-bold text-white">Proposal Signed & Booked</h3>
                <p className="text-[12px] text-white/50 leading-relaxed">
                  Thank you! This proposal has been accepted. The digital agreement signature and
                  deposit milestones are locked.
                </p>
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 mt-4 text-left">
                  <span className="text-[9.5px] text-emerald-400 font-semibold block uppercase">
                    Signed Digitally By
                  </span>
                  <span className="text-[13px] font-bold text-white">
                    {(proposal as any).signature_name}
                  </span>
                </div>
                {/* A client coming back to the link still needs to know where to go next. Not
                    "pay the advance": proposal milestones don't learn about payments, so it may be
                    paid already; the portal shows what's due. */}
                <p className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-left text-[12px] text-white/70">
                  Your payment schedule, what's due and, later, your photos are in your client
                  portal. {studioName} will send you how to pay (UPI or bank transfer).
                </p>
                <Link
                  to="/login"
                  className="w-full h-9 rounded-lg bg-white text-black text-[12px] font-bold flex items-center justify-center gap-1 transition hover:bg-white/90 mt-2"
                >
                  Enter Client Portal <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <p className="text-[10.5px] text-white/40">
                  Log in with the email this proposal was sent to.
                </p>
              </div>
            ) : !canSign && bookingStep !== "confirmed" ? (
              <div className="text-center py-6 space-y-3">
                <FileText className="h-10 w-10 text-white/30 mx-auto" />
                <h3 className="text-[15px] font-bold text-white">
                  {proposal.is_current === false
                    ? "A newer version exists"
                    : isExpired
                      ? "This proposal has expired"
                      : "Not ready to sign yet"}
                </h3>
                <p className="text-[12px] text-white/50 leading-relaxed">
                  {proposal.is_current === false
                    ? `Ask ${studioName} for the latest link.`
                    : isExpired
                      ? `It was valid until ${formatDisplayDate(proposal.valid_until)}. Ask ${studioName} for an updated proposal.`
                      : `${proposal.organizations?.name || "The studio"} will send this proposal when it is ready.`}
                </p>
              </div>
            ) : bookingStep === "review" ? (
              <div className="space-y-4">
                <h3 className="text-[15px] font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[var(--op-brand)]" /> Secure Proposal Lock
                </h3>
                <p className="text-[12px] text-white/50 leading-relaxed">
                  Carefully review the proposed packages, price list, terms, and the payment
                  milestones. Ready to finalize?
                </p>
                {bookingAdvanceMilestone && (
                  <div className="rounded-lg bg-white/[0.02] border border-white/5 p-4 flex justify-between items-center mt-2">
                    <div>
                      {/* A revised version keeps the advance already paid: don't ask again (ISSUE-072). */}
                      <span className="text-[9px] uppercase tracking-wider text-white/40 block">
                        {bookingAdvanceMilestone.paid
                          ? "Booking advance received"
                          : "Booking Advance Required"}
                      </span>
                      <span className="text-[12px] text-white/70">
                        {bookingAdvanceMilestone.name} ({bookingAdvanceMilestone.pct}%)
                      </span>
                    </div>
                    <span className="text-[16px] font-bold text-white font-mono">
                      ₹{bookingAdvanceMilestone.amount.toLocaleString("en-IN")}
                    </span>
                  </div>
                )}
                <button
                  onClick={() => setBookingStep("sign")}
                  className="w-full h-10 rounded-lg bg-[var(--op-brand)] text-white text-[12.5px] font-bold flex items-center justify-center gap-1 transition hover:opacity-90 mt-2"
                >
                  Accept Proposal & Sign
                </button>
              </div>
            ) : bookingStep === "sign" ? (
              <div className="space-y-4">
                <h3 className="text-[14px] font-bold text-white">1. Digital Agreement</h3>
                <p className="text-[11.5px] text-white/40 leading-relaxed">
                  By signing your name below, you accept the commercial proposal, pricing rates,
                  schedule milestones, and terms.
                </p>
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-white/40">
                    Full Legal Name
                  </label>
                  <input
                    value={signatureName}
                    onChange={(e) => setSignatureName(e.target.value)}
                    placeholder="Type your signature name…"
                    className="mt-1 w-full h-9 rounded-lg bg-white/[0.03] border border-white/10 text-[12.5px] text-white px-3 outline-none focus:border-white/20"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setBookingStep("review")}
                    disabled={bookingMut.isPending}
                    className="flex-1 h-9 rounded-lg border border-white/10 text-white/80 text-[11.5px] transition hover:bg-white/5 disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleVerifySignature}
                    disabled={bookingMut.isPending}
                    className="flex-1 h-9 rounded-lg bg-white text-black text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition hover:bg-white/90 disabled:opacity-50"
                  >
                    {bookingMut.isPending ? (
                      <>
                        {/* Signing sets up the project, portal login and invoices, which can take
                            several seconds; say so rather than spin silently (ISSUE-089). */}
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Booking you in…
                      </>
                    ) : (
                      "Sign & Confirm"
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center py-4 space-y-4">
                <div className="h-12 w-12 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto animate-bounce">
                  <CheckCircle className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-[16px] font-bold text-white">
                    You're booked with {credentials?.studioName || studioName}
                  </h3>
                  <p className="text-[11.5px] text-white/50 leading-relaxed mt-1">
                    Here's what happens next.
                  </p>
                </div>

                {/* Next steps, so the client knows how to pay and where to log in (ISSUE-056). */}
                <ol className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left text-[12px] text-white/70">
                  {credentials?.advance ? (
                    <li>
                      <span className="font-semibold text-white">1. Pay the advance.</span>{" "}
                      {credentials.advance.label}: ₹
                      {credentials.advance.amount.toLocaleString("en-IN")}.{" "}
                      {credentials?.studioName || studioName} will send you how to pay (UPI or bank
                      transfer). Your date is held once it's in.
                    </li>
                  ) : (
                    <li>
                      <span className="font-semibold text-white">1. Payments.</span> Your payment
                      schedule is in the portal.
                    </li>
                  )}
                  <li>
                    <span className="font-semibold text-white">
                      2. Log in to your client portal
                    </span>{" "}
                    to see your schedule, payments and, later, your photos.
                  </li>
                  {credentials?.tempPassword && (
                    <li>
                      <span className="font-semibold text-white">3. Save your login.</span> The
                      password below is shown only once. You can change it after you log in.
                    </li>
                  )}
                </ol>

                {credentials && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-left space-y-2.5 relative">
                    <span className="text-[9.5px] uppercase tracking-wider text-emerald-400 font-semibold">
                      CLIENT PORTAL ACCESS
                    </span>
                    <div className="space-y-1.5 rounded-lg bg-black/40 border border-white/5 p-3 text-[11px] font-mono text-white/80">
                      <div>
                        <span className="text-white/40">Email:</span> {credentials.email}
                      </div>
                      {credentials.tempPassword && (
                        <div>
                          <span className="text-white/40">Password:</span>{" "}
                          {credentials.tempPassword}
                        </div>
                      )}
                    </div>
                    {credentials.tempPassword ? (
                      <button
                        onClick={() => {
                          const text = `Email: ${credentials.email}\nPassword: ${credentials.tempPassword}\nURL: ${window.location.origin}/login`;
                          navigator.clipboard.writeText(text);
                          toast.success("Client portal credentials copied!");
                        }}
                        className="w-full h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-[11px] flex items-center justify-center gap-1.5 transition"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy credentials
                      </button>
                    ) : (
                      <p className="text-[10px] text-white/40 italic">
                        Log in using your existing account credentials.
                      </p>
                    )}
                  </div>
                )}

                <Link
                  to="/login"
                  className="w-full h-9 rounded-lg bg-white text-black text-[12px] font-bold flex items-center justify-center gap-1 transition hover:bg-white/90 mt-2"
                >
                  Enter Client Portal <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
