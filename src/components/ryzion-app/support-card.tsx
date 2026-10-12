import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { LifeBuoy } from "lucide-react";
import { createSupportTicket } from "@/lib/support.functions";

/**
 * In-app support form (Settings → Help & support). Submits to Zoho Desk via createSupportTicket.
 * On success we show the ticket number; on any failure the server returns an "email us" message,
 * which we surface so the customer is never stuck. Reachable even on an expired trial (the server
 * fn uses requireSupabaseAuthAllowExpired).
 */
export function SupportCard() {
  const submit = useServerFn(createSupportTicket);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending">("idle");

  const canSend = subject.trim().length >= 3 && message.trim().length >= 10 && status === "idle";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setStatus("sending");
    try {
      const res = await submit({ data: { subject: subject.trim(), message: message.trim() } });
      if (res.ok) {
        toast.success(
          res.ticketNumber
            ? `Ticket #${res.ticketNumber} created — we'll reply by email.`
            : "Thanks — your request has been sent.",
        );
        setSubject("");
        setMessage("");
      } else {
        toast.error(res.message || "Couldn't send. Please email hello@ryzionos.com.");
      }
    } catch {
      toast.error("Something went wrong. Please email hello@ryzionos.com.");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
      <div className="mb-4 flex items-center gap-2">
        <LifeBuoy className="h-4 w-4 text-[#a8bcff]" />
        <h2 className="text-sm font-medium">Help &amp; support</h2>
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-white/50">
        Tell us what you need and we'll open a support ticket. We reply by email, usually within one
        business day. You can also write to{" "}
        <a href="mailto:hello@ryzionos.com" className="text-[#a8bcff] hover:underline">
          hello@ryzionos.com
        </a>
        .
      </p>

      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-[11px] text-white/40">Subject</label>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={200}
            placeholder="Briefly, what's this about?"
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm outline-none placeholder:text-white/25 focus:border-[var(--op-brand)]/50"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-white/40">Message</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={5000}
            rows={5}
            placeholder="Describe the issue or question. Include steps, links, or screenshots if helpful."
            className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm outline-none placeholder:text-white/25 focus:border-[var(--op-brand)]/50"
          />
        </div>
        <button
          type="submit"
          disabled={!canSend}
          className="rounded-xl border border-[var(--op-brand)]/40 bg-[var(--op-brand)]/10 px-4 py-2 text-sm font-medium text-[#a8bcff] transition hover:bg-[var(--op-brand)]/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {status === "sending" ? "Sending…" : "Send to support"}
        </button>
      </form>
    </div>
  );
}
