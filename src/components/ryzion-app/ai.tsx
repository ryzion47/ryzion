import { useRef, useState } from "react";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import { chatWithCopilot } from "@/lib/ai.functions";
import {
  Sparkles,
  Send,
  Wand2,
  Image as ImageIcon,
  FileText,
  Mic,
  MessageSquare,
  Zap,
  TrendingUp,
  Camera,
  Users,
  Loader2,
} from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

const skills: { icon: any; name: string; body: string; prompt: string }[] = [
  {
    icon: Camera,
    name: "AI Culling brief",
    body: "Get a culling checklist tuned to your album.",
    prompt:
      "Give me a culling checklist for a 12-hour Indian wedding shoot with 3 photographers. Include eye/blur/duplicate rules and expected cull ratio.",
  },
  {
    icon: ImageIcon,
    name: "Highlight reel script",
    body: "Draft a 90s reel script from a wedding brief.",
    prompt:
      "Draft a 90-second highlight reel script and shot order for a Punjabi wedding, mixing haldi, mehendi, sangeet and pheras. Suggest 2 music mood options.",
  },
  {
    icon: FileText,
    name: "Contract draft",
    body: "Custom Indian wedding contract with GST + T&C.",
    prompt:
      "Draft a wedding photography contract for a 2-day Bengaluru wedding, INR 3.5L package, 50% advance, 18% GST, delivery in 45 days. Include cancellation and force majeure.",
  },
  {
    icon: Users,
    name: "Lead enrichment",
    body: "Turn a raw enquiry into a scored lead brief.",
    prompt:
      "Here's an inbound enquiry: 'Hi, need photographer for Dec wedding in Udaipur, 3 days, budget flexible'. Enrich into: likely budget band, style guess, next 3 questions to ask.",
  },
  {
    icon: MessageSquare,
    name: "Client reply",
    body: "On-brand WhatsApp reply, Hindi or English.",
    prompt:
      "Draft a warm WhatsApp reply in English + Hindi to a bride asking for a payment extension of 2 weeks. Keep the deadline firm but empathetic.",
  },
  {
    icon: Mic,
    name: "Voice-to-brief",
    body: "Turn a rough voice note into a project brief.",
    prompt:
      "Turn this into a project brief with sections (Couple, Dates, Venues, Deliverables, Team, Risks): 'Aarav and Sneha, 14-16 Feb, Jaipur, want candid + traditional, drone, 2 albums, small guest list 200'.",
  },
];

export function AIPage() {
  const call = useServerFn(chatWithCopilot);
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Hey — I'm Ryzion Copilot. Ask me to cull an album, draft a contract, or reply to a client. What's on your desk right now?",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setInput("");
    setError(null);
    const next = [...messages, { role: "user", content: trimmed } as Msg];
    setMessages(next);
    setBusy(true);
    try {
      const { text: reply } = await call({ data: { messages: next } });
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 999999, behavior: "smooth" }));
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout activePath="/app/ai" breadcrumb={["Studio", "AI Copilot"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--op-brand)]/40 bg-[var(--op-brand)]/10 px-3 py-1 text-[11px] text-[#a8bcff]">
            <Sparkles className="h-3 w-3" />
            Ryzion Copilot · Gemini 3 Flash
          </div>
          <h1 className="text-4xl font-semibold tracking-tight">Your studio, on autopilot.</h1>
          <p className="mt-2 text-sm text-white/50">
            Live, grounded in your studio operations. Nothing here is a mock.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
          <div ref={scrollRef} className="max-h-[52vh] space-y-4 overflow-y-auto pr-1">
            {messages.map((c, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${c.role === "user" ? "justify-end" : "gap-3"}`}
              >
                {c.role === "assistant" && (
                  <div className="mt-1 inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--op-brand)] to-purple-500">
                    <Sparkles className="h-4 w-4 text-white" />
                  </div>
                )}
                <div
                  className={`max-w-[75%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm ${c.role === "user" ? "bg-white text-black" : "border border-[var(--op-line-strong)] bg-white/5 text-white/90"}`}
                >
                  {c.content}
                </div>
              </motion.div>
            ))}
            {busy && (
              <div className="flex gap-3">
                <div className="mt-1 inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--op-brand)] to-purple-500">
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                </div>
                <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/5 px-4 py-3 text-sm text-white/60">
                  Thinking…
                </div>
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}
          </div>

          <div className="mt-6 rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-2">
            <div className="mb-2 flex flex-wrap gap-1.5 px-2 text-[10px] text-white/50">
              {[
                "Summarize this week",
                "Draft a follow-up",
                "Plan a timeline",
                "Generate a quote",
              ].map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  disabled={busy}
                  className="rounded-md border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 hover:border-[var(--op-brand)]/40 disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex items-center gap-2 p-1"
            >
              <Wand2 className="ml-2 h-4 w-4 text-[var(--op-brand)]" />
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Ryzion OS anything — 'summarize this week' or 'draft a follow-up to Meera'"
                className="flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-white/30"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                Send
              </button>
            </form>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium">Session</h2>
              <button
                onClick={() => setMessages(messages.slice(0, 1))}
                className="text-[10px] text-white/40 hover:text-white/80"
              >
                Reset
              </button>
            </div>
            <div className="space-y-2 text-xs text-white/70">
              <div className="flex justify-between">
                <span className="text-white/50">Messages</span>
                <span>{messages.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Model</span>
                <span>Gemini 3 Flash</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Latency</span>
                <span>~1.2s</span>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-medium">
              <TrendingUp className="h-4 w-4" />
              Tips
            </h2>
            <ul className="space-y-2 text-xs text-white/60">
              <li>• Paste raw client messages — Copilot rewrites them on-brand.</li>
              <li>• Ask for JSON when piping to another tool.</li>
              <li>• Add "in Hindi" or "in Tamil" to any prompt.</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="mt-8">
        <h2 className="mb-4 text-sm font-medium text-white/80">AI skills</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {skills.map((s, i) => (
            <motion.div
              key={s.name}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="group rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl transition hover:border-[var(--op-brand)]/40"
            >
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--op-brand)]/20 to-purple-500/20 text-[#a8bcff]">
                <s.icon className="h-4 w-4" />
              </div>
              <div className="mt-3 text-sm font-medium">{s.name}</div>
              <div className="mt-1 text-xs text-white/50">{s.body}</div>
              <button
                onClick={() => send(s.prompt)}
                disabled={busy}
                className="mt-3 inline-flex items-center gap-1 text-[11px] text-[#a8bcff] disabled:opacity-40"
              >
                <Zap className="h-3 w-3" />
                Run
              </button>
            </motion.div>
          ))}
        </div>
      </div>
    </Layout>
  );
}
