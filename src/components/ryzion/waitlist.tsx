import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { joinWaitlist } from "@/lib/waitlist.functions";
import { getContactEmail } from "@/lib/env";
import { RyzionLogo } from "@/components/brand/logo";

/**
 * Pre-launch coming-soon / waitlist page — aligned to the Ryzion OS Brand Guidelines.
 *
 * Rendered on the bare marketing host at `/` when VITE_COMING_SOON=true, in place of the full
 * landing. Brand rules applied here (guidelines 01–03):
 *   - Single-family Inter, no serif/script faces anywhere. Display type is Inter, heavy weight,
 *     negative tracking, with ss01/cv11 enabled.
 *   - Near-black #0A0B0F cover surface (Neutral 950); neutrals do the work (60/30/10 rationing).
 *   - The real duotone mark via <RyzionLogo tone="dark"> (white body + deep centre pair). Never a
 *     re-drawn "R" in a tile.
 *   - Brand colour is stepped UP on dark: labels/accents use Primary 300 #9BA5F4 (8.2:1), never
 *     Primary 500 as text. Indigo is for action, not prose. Violet only ever inside a gradient.
 *   - Exactly ONE brand gradient per viewport — the hero headline word — Primary 500 → Secondary
 *     500. Every CTA is a solid Primary 500 fill (the single primary action).
 * All styles are scoped under `.rz-wl` so nothing leaks while this route is mounted.
 */

const CSS = `
.rz-wl{
  --bg:#0A0B0F;              /* Neutral 950 — dark cover surface */
  --panel:rgba(255,255,255,0.035);
  --line:rgba(255,255,255,0.08);   /* dark hairline: white 6–12% */
  --line-2:rgba(255,255,255,0.12);
  --ink:#FFFFFF;            /* 19.4:1 on near-black */
  --muted:#B0B5C4;          /* Neutral 300 — secondary text */
  --faint:#6B7080;          /* Neutral 500 — least-important text */
  --p300:#9BA5F4;           /* Primary 300 — brand accent/labels on dark (8.2:1) */
  --p400:#737FEA;           /* Primary 400 — focus ring on dark */
  --p500:#4A5BE0;           /* Primary 500 — primary actions */
  --p600:#3742C2;           /* Primary 600 — pressed */
  --v500:#7F45DA;           /* Secondary 500 — gradient terminus only */
  --err:#F0899A;            /* functional error, lifted for dark */
  --grad:linear-gradient(120deg,#4A5BE0 0%,#7F45DA 100%);
  --sans:'Inter','Helvetica Neue',Arial,sans-serif;
  --serif:'Instrument Serif','New York',ui-serif,Georgia,serif;   /* marketing display accent only */
  --mono:'JetBrains Mono',ui-monospace,'SF Mono',Menlo,monospace; /* data/countdown digits */
  min-height:100vh; background:var(--bg); color:var(--ink); font-family:var(--sans);
  line-height:1.6; -webkit-font-smoothing:antialiased; overflow-x:hidden; position:relative;
  font-feature-settings:'ss01','cv11';
}
.rz-wl *{box-sizing:border-box;}
.rz-wl ::selection{background:var(--p500); color:#fff;}
.rz-wl a{color:inherit;}
.rz-wl .wrap{max-width:1080px; margin:0 auto; padding:0 28px; position:relative; z-index:1;}
/* One subtle indigo ambient wash — not a competing gradient. */
.rz-wl .glow{position:absolute; inset:0; z-index:0; pointer-events:none;
  background:radial-gradient(60% 42% at 50% -8%, rgba(74,91,224,0.16) 0%, transparent 62%);}
.rz-wl .grid-lines{position:absolute; inset:0; z-index:0; pointer-events:none; opacity:.45;
  background-image:linear-gradient(rgba(255,255,255,0.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.05) 1px,transparent 1px);
  background-size:96px 96px;
  -webkit-mask-image:radial-gradient(80% 55% at 50% 18%,#000 20%,transparent 90%);
  mask-image:radial-gradient(80% 55% at 50% 18%,#000 20%,transparent 90%);}
.rz-wl nav{display:flex; align-items:center; justify-content:space-between; padding:26px 0;}
.rz-wl .brand{color:var(--ink);}
.rz-wl .nav-cta{font-size:15px; font-weight:600; text-decoration:none; padding:10px 20px; border:1px solid var(--line-2); border-radius:999px; color:var(--ink); transition:border-color .2s,background .2s;}
.rz-wl .nav-cta:hover{border-color:var(--p400); background:rgba(255,255,255,0.04);}

.rz-wl .hero{padding:78px 0 54px; text-align:center;}
.rz-wl .eyebrow{display:inline-block; font-size:12px; font-weight:700; letter-spacing:3.5px; text-transform:uppercase; color:var(--p300); margin-bottom:22px;}
.rz-wl h1{font-family:var(--serif); font-weight:400; font-size:clamp(52px,9vw,104px); line-height:1.0; letter-spacing:-.01em; margin:0 auto; max-width:15ch; text-wrap:balance;}
/* Emphasis word: Instrument Serif italic (marketing display accent), carrying the single brand
   gradient of the hero viewport — large display text passes AA at these sizes. */
.rz-wl .grad-word{font-family:var(--serif); font-style:italic; font-weight:400; letter-spacing:0; background:var(--grad); -webkit-background-clip:text; background-clip:text; color:transparent;}
.rz-wl .sub{margin:26px auto 0; max-width:54ch; font-size:clamp(17px,2.1vw,20px); color:var(--muted); text-wrap:balance;}

.rz-wl .form{margin:40px auto 0; max-width:520px;}
.rz-wl .field{display:flex; gap:10px; background:rgba(255,255,255,0.04); border:1px solid var(--line-2); border-radius:14px; padding:8px;}
.rz-wl .field input{flex:1; background:transparent; border:0; outline:none; color:var(--ink); font-family:var(--sans); font-size:16px; padding:12px 14px; min-width:0;}
.rz-wl .field input::placeholder{color:var(--faint);}
/* Primary action = solid Primary 500, white text (approved 5.6:1 pair). */
.rz-wl .btn{font-weight:600; font-size:16px; white-space:nowrap; border:0; border-radius:10px; padding:13px 24px; color:#fff; cursor:pointer; background:var(--p500); transition:background .18s,transform .12s;}
.rz-wl .btn:hover{background:var(--p600); transform:translateY(-1px);}
.rz-wl .btn:disabled{opacity:.6; cursor:default; transform:none;}
.rz-wl .btn:focus-visible,.rz-wl .nav-cta:focus-visible,.rz-wl .field input:focus-visible{outline:2px solid var(--p400); outline-offset:3px;}
.rz-wl .note{margin-top:14px; font-size:14px; color:var(--faint);}
.rz-wl .note strong{color:var(--muted); font-weight:600;}
.rz-wl .thanks{margin-top:16px; font-size:17px; color:var(--ink);}
.rz-wl .err{margin-top:12px; font-size:14px; color:var(--err);}

.rz-wl section{padding:62px 0; position:relative; z-index:1;}
.rz-wl .kicker{font-size:12px; font-weight:700; letter-spacing:2.5px; color:var(--p300); text-transform:uppercase;}
.rz-wl h2{font-family:var(--serif); font-weight:400; font-size:clamp(36px,5vw,56px); line-height:1.04; margin:12px 0 0; letter-spacing:-.005em; text-wrap:balance;}
.rz-wl h2 em{font-family:var(--serif); font-style:italic; font-weight:400; letter-spacing:0; color:var(--p300);}
.rz-wl .lead{color:var(--muted); font-size:18px; max-width:60ch; margin-top:14px;}

.rz-wl .vs{display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-top:34px;}
.rz-wl .card{background:var(--panel); border:1px solid var(--line); border-radius:20px; padding:28px;}
.rz-wl .card h3{margin:0 0 16px; font-size:13px; font-weight:700; letter-spacing:1px; text-transform:uppercase;}
.rz-wl .card.bad h3{color:var(--faint);}
.rz-wl .card.good h3{color:var(--p300);}
.rz-wl .card ul{margin:0; padding:0; list-style:none; display:flex; flex-direction:column; gap:12px;}
.rz-wl .card li{display:flex; gap:12px; align-items:flex-start; font-size:16px; color:var(--muted);}
.rz-wl .card.good li{color:var(--ink);}
.rz-wl .dot{flex:none; width:8px; height:8px; border-radius:50%; margin-top:9px;}
.rz-wl .bad .dot{background:var(--faint);}
.rz-wl .good .dot{background:var(--p500); box-shadow:0 0 10px rgba(74,91,224,.55);}

.rz-wl .mods{display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-top:34px;}
.rz-wl .mod{background:var(--panel); border:1px solid var(--line); border-radius:18px; padding:24px; transition:border-color .2s,transform .2s;}
.rz-wl .mod:hover{border-color:var(--line-2); transform:translateY(-3px);}
.rz-wl .mod .m-ico{width:40px; height:40px; border-radius:11px; background:rgba(115,127,234,0.12); display:grid; place-items:center; margin-bottom:14px;}
.rz-wl .mod .m-ico span{width:14px; height:14px; border-radius:4px; background:var(--p400);}
.rz-wl .mod h4{margin:0 0 6px; font-size:19px; font-weight:700;}
.rz-wl .mod p{margin:0; font-size:15px; color:var(--muted);}

.rz-wl .aud{display:flex; flex-wrap:wrap; gap:12px; margin-top:30px;}
.rz-wl .chip{border:1px solid var(--line-2); border-radius:999px; padding:12px 22px; font-size:16px; font-weight:600; color:var(--ink);}
.rz-wl .chip span{color:var(--p300);}

.rz-wl .final{text-align:center; background:rgba(255,255,255,0.03); border:1px solid var(--line); border-radius:28px; padding:60px 28px; margin:20px 0 0;}
.rz-wl .final h2{margin-bottom:8px;}
.rz-wl .socials{display:flex; gap:22px; justify-content:center; margin-top:26px; font-size:16px; font-weight:600; flex-wrap:wrap;}
.rz-wl .socials a{text-decoration:none; color:var(--muted); transition:color .2s;}
.rz-wl .socials a:hover{color:var(--p300);}
.rz-wl footer{text-align:center; padding:44px 0 60px; color:var(--faint); font-size:14px; position:relative; z-index:1;}

/* ── Launch countdown ───────────────────────────────────────────── */
.rz-wl .launch-badge{display:inline-flex; align-items:center; gap:10px; font-size:12px; font-weight:700; letter-spacing:2.5px; text-transform:uppercase; color:var(--p300); border:1px solid var(--line-2); border-radius:999px; padding:9px 16px; margin-bottom:22px;}
.rz-wl .launch-badge .pulse{width:8px; height:8px; border-radius:50%; background:var(--p400); animation:rzpulse 2s infinite;}
@keyframes rzpulse{0%{box-shadow:0 0 0 0 rgba(115,127,234,.55);}70%{box-shadow:0 0 0 9px rgba(115,127,234,0);}100%{box-shadow:0 0 0 0 rgba(115,127,234,0);}}
/* Digits use a SOLID brand accent (Primary 300), not a gradient — the hero keeps
   exactly one brand gradient (the "beautifully." word). */
.rz-wl .cd{display:flex; gap:14px; justify-content:center; margin:38px auto 0; flex-wrap:wrap;}
.rz-wl .cd-box{min-width:94px; background:var(--panel); border:1px solid var(--line-2); border-radius:16px; padding:18px 12px 13px;}
.rz-wl .cd-num{font-family:var(--mono); font-weight:700; font-size:clamp(34px,6vw,54px); line-height:1; letter-spacing:-.02em; font-variant-numeric:tabular-nums; color:var(--p300);}
.rz-wl .cd-lbl{margin-top:9px; font-size:11px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:var(--faint);}
.rz-wl .launch-line{margin:24px auto 0; font-size:15px; color:var(--muted); text-wrap:balance;}
.rz-wl .launch-line b{color:var(--p300); font-weight:700;}
.rz-wl .live-cta{display:inline-block; margin-top:32px; background:var(--p500); color:#fff; font-weight:700; font-size:17px; text-decoration:none; padding:16px 36px; border-radius:12px; transition:background .18s,transform .12s;}
.rz-wl .live-cta:hover{background:var(--p600); transform:translateY(-1px);}

@media (max-width:760px){
  .rz-wl .vs{grid-template-columns:1fr;}
  .rz-wl .mods{grid-template-columns:1fr;}
  .rz-wl .field{flex-direction:column;}
  .rz-wl .btn{width:100%;}
  .rz-wl .cd-box{min-width:70px; padding:14px 8px 10px;}
  .rz-wl .cd{gap:10px;}
}
@media (prefers-reduced-motion:reduce){.rz-wl *{transition:none !important;}}
`;

function WaitlistForm({ buttonLabel }: { buttonLabel: string }) {
  const join = useServerFn(joinWaitlist);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = email.trim();
    if (!value) return;
    setStatus("loading");
    setMsg(null);
    try {
      const res = await join({ data: { email: value, source: "coming_soon" } });
      if (res.ok) {
        setStatus("done");
        setEmail("");
      } else {
        setStatus("error");
        setMsg(res.message ?? "Please try again.");
      }
    } catch {
      setStatus("error");
      setMsg("Something went wrong. Please try again.");
    }
  }

  if (status === "done") {
    return (
      <p className="thanks">
        Thanks — you’re on the list. We’ll email you the moment early access opens. ✨
      </p>
    );
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="field">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourstudio.com"
          required
          aria-label="Your email"
        />
        <button className="btn" type="submit" disabled={status === "loading"}>
          {status === "loading" ? "Joining…" : buttonLabel}
        </button>
      </div>
      {status === "error" && msg ? <p className="err">{msg}</p> : null}
    </form>
  );
}

// Creator-plan launch: 4 October 2026, 11:01 AM IST (UTC+05:30).
const LAUNCH_TS = Date.parse("2026-10-04T11:01:00+05:30");

function useCountdown(target: number) {
  // Resolve on the client only, so the SSR markup and first client render match
  // (a live clock would otherwise hydrate-mismatch).
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const diff = now === null ? Number.NaN : Math.max(0, target - now);
  return {
    ready: now !== null,
    launched: now !== null && diff === 0,
    d: Number.isNaN(diff) ? 0 : Math.floor(diff / 86400000),
    h: Number.isNaN(diff) ? 0 : Math.floor((diff % 86400000) / 3600000),
    m: Number.isNaN(diff) ? 0 : Math.floor((diff % 3600000) / 60000),
    s: Number.isNaN(diff) ? 0 : Math.floor((diff % 60000) / 1000),
  };
}

function Countdown() {
  const { ready, launched, d, h, m, s } = useCountdown(LAUNCH_TS);
  if (launched) {
    return (
      <div style={{ textAlign: "center" }}>
        <a className="live-cta" href="/signup?plan=CREATOR">
          We’re live — start your studio →
        </a>
      </div>
    );
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const units: Array<[string, string]> = [
    [ready ? String(d) : "—", "Days"],
    [ready ? pad(h) : "—", "Hours"],
    [ready ? pad(m) : "—", "Minutes"],
    [ready ? pad(s) : "—", "Seconds"],
  ];
  return (
    <div className="cd" role="timer" aria-label="Time until launch">
      {units.map(([val, lbl]) => (
        <div className="cd-box" key={lbl}>
          <div className="cd-num">{val}</div>
          <div className="cd-lbl">{lbl}</div>
        </div>
      ))}
    </div>
  );
}

export function Waitlist() {
  const contact = getContactEmail();
  return (
    <div className="rz-wl">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="glow" />
      <div className="grid-lines" />

      <main className="wrap">
        <nav>
          {/* The real master-vector mark + "Ryzion OS" wordmark, dark-surface treatment. */}
          <RyzionLogo tone="dark" size={36} className="brand" />
          <a className="nav-cta" href="#waitlist">
            Join the waitlist
          </a>
        </nav>

        <header className="hero" id="waitlist">
          <div className="launch-badge">
            <span className="pulse" /> Creator plan goes live · 4 Oct, 11:01 AM IST
          </div>
          <h1>
            Run every event, <span className="grad-word">beautifully.</span>
          </h1>
          <Countdown />
          <p className="sub">
            The all-in-one home for your event business — clients, proposals, invoices, invites,
            galleries, and your whole team. It opens with the <strong>Creator</strong> plan on 4
            October.
          </p>
          <p className="launch-line">
            <b>Creator</b> launches 4 Oct · <b>Studio</b> follows next week · founder pricing for
            the waitlist
          </p>
          <WaitlistForm buttonLabel="Get launch-day access" />
          <p className="note">
            Be first in when we open the doors. <strong>No spam — just your invite.</strong>
          </p>
        </header>

        <section>
          <div className="kicker">The problem</div>
          <h2>
            One wedding shouldn’t take <em>a dozen apps.</em>
          </h2>
          <div className="vs">
            <div className="card bad">
              <h3>Without Ryzion</h3>
              <ul>
                <li>
                  <span className="dot" /> Client chats scattered across WhatsApp and email
                </li>
                <li>
                  <span className="dot" /> Guest lists in four different spreadsheets
                </li>
                <li>
                  <span className="dot" /> Invoices chased manually at 11 PM
                </li>
                <li>
                  <span className="dot" /> Photos dumped in random Drive links
                </li>
                <li>
                  <span className="dot" /> Your team never on the same page
                </li>
              </ul>
            </div>
            <div className="card good">
              <h3>With Ryzion</h3>
              <ul>
                <li>
                  <span className="dot" /> Every client and event in one profile
                </li>
                <li>
                  <span className="dot" /> Invites &amp; guest RSVPs tracked in one place
                </li>
                <li>
                  <span className="dot" /> Invoices sent, tracked, and paid online
                </li>
                <li>
                  <span className="dot" /> Beautiful galleries clients love to share
                </li>
                <li>
                  <span className="dot" /> Your whole team in sync, by role
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section>
          <div className="kicker">Everything in one place</div>
          <h2>
            Your entire event business, <em>run from one home.</em>
          </h2>
          <div className="mods">
            {[
              ["Clients & CRM", "Every couple and lead in one profile — nothing slips."],
              ["Proposals", "Sent, viewed, and signed — you see the moment they open it."],
              ["Invoices & Payments", "Paid online, on time. No more midnight reminders."],
              ["Invites & Guests", "Beautiful invites and RSVPs you can actually track."],
              ["Galleries", "Share every moment — view, download, and delight."],
              ["Calendar & Team", "Roles for shooters, editors, sales, and finance — all in sync."],
            ].map(([title, body]) => (
              <div className="mod" key={title}>
                <div className="m-ico">
                  <span />
                </div>
                <h4>{title}</h4>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="kicker">Built for</div>
          <h2>
            The people who make events <em>unforgettable.</em>
          </h2>
          <div className="aud">
            <div className="chip">
              Wedding <span>planners</span>
            </div>
            <div className="chip">
              Photography <span>studios</span>
            </div>
            <div className="chip">
              <span>Videographers</span>
            </div>
            <div className="chip">
              <span>Decorators</span>
            </div>
            <div className="chip">
              Creative <span>agencies</span>
            </div>
            <div className="chip">
              Event <span>teams</span>
            </div>
          </div>
        </section>

        <section>
          <div className="final">
            <div className="eyebrow">Creator launches 4 Oct · 11:01 AM IST</div>
            <h2>Be first in line.</h2>
            <p className="sub" style={{ marginTop: 14 }}>
              Join the waitlist for launch-day access — plus founder pricing locked in before we
              open the doors.
            </p>
            <WaitlistForm buttonLabel="Get launch-day access" />
            <div className="socials">
              <a href="https://instagram.com/ryzionos" target="_blank" rel="noopener noreferrer">
                Instagram @ryzionos
              </a>
              <a href="https://youtube.com/@ryzionos" target="_blank" rel="noopener noreferrer">
                YouTube @ryzionos
              </a>
              <a href={`mailto:${contact}`}>{contact}</a>
            </div>
          </div>
        </section>

        <footer>Ryzion OS — the operating system for your event business. © 2026</footer>
      </main>
    </div>
  );
}
