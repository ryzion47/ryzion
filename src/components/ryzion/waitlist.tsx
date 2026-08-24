import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { joinWaitlist } from "@/lib/waitlist.functions";
import { getContactEmail } from "@/lib/env";

/**
 * Pre-launch coming-soon / waitlist page (the "Ryzion Waitlist" design).
 *
 * Rendered on the bare marketing host at `/` when VITE_COMING_SOON=true, in place of the full
 * landing. All styles are scoped under `.rz-wl` so nothing leaks into the rest of the app while
 * this route is mounted. The email forms POST to the joinWaitlist server function (rate-limited,
 * stored in Supabase) with real loading / success / error states.
 */

const CSS = `
.rz-wl{
  --bg:#0a0912; --bg-soft:#100e1c; --surface:#16142268; --surface-solid:#171528;
  --line:rgba(255,255,255,.09); --line-strong:rgba(255,255,255,.18);
  --ink:#f5f4fb; --muted:#a6a2bd; --faint:#726d8a; --brand:#737FEA; --brand-2:#A66EE8;
  --grad:linear-gradient(120deg,#737FEA 0%,#A66EE8 100%);
  --sans:'Inter','Helvetica Neue',Arial,sans-serif;
  --serif:'Instrument Serif','Cormorant Garamond',Georgia,serif;
  min-height:100vh; background:var(--bg); color:var(--ink); font-family:var(--sans);
  line-height:1.6; -webkit-font-smoothing:antialiased; overflow-x:hidden; position:relative;
}
.rz-wl *{box-sizing:border-box;}
.rz-wl ::selection{background:var(--brand); color:#fff;}
.rz-wl a{color:inherit;}
.rz-wl .wrap{max-width:1080px; margin:0 auto; padding:0 28px; position:relative; z-index:1;}
.rz-wl .glow{position:absolute; inset:0; z-index:0; pointer-events:none;
  background:radial-gradient(60% 40% at 50% -6%,#737FEA33 0%,transparent 60%),radial-gradient(50% 40% at 88% 12%,#A66EE822 0%,transparent 60%),radial-gradient(48% 40% at 6% 30%,#4A5BE022 0%,transparent 60%);}
.rz-wl .grid-lines{position:absolute; inset:0; z-index:0; pointer-events:none; opacity:.5;
  background-image:linear-gradient(#ffffff08 1px,transparent 1px),linear-gradient(90deg,#ffffff08 1px,transparent 1px);
  background-size:90px 90px;
  -webkit-mask-image:radial-gradient(80% 55% at 50% 20%,#000 20%,transparent 90%);
  mask-image:radial-gradient(80% 55% at 50% 20%,#000 20%,transparent 90%);}
.rz-wl nav{display:flex; align-items:center; justify-content:space-between; padding:26px 0;}
.rz-wl .brand{display:flex; align-items:center; gap:12px; font-family:var(--serif); font-size:30px; letter-spacing:.5px;}
.rz-wl .mark{width:38px; height:38px; border-radius:10px; background:var(--grad); display:grid; place-items:center; font-family:var(--sans); font-weight:800; font-size:20px; color:#fff; box-shadow:0 8px 24px #737FEA44;}
.rz-wl .nav-cta{font-family:var(--sans); font-size:15px; font-weight:600; text-decoration:none; padding:10px 20px; border:1px solid var(--line-strong); border-radius:999px; color:var(--ink); transition:border-color .2s,background .2s;}
.rz-wl .nav-cta:hover{border-color:var(--brand); background:#ffffff08;}
.rz-wl .hero{padding:78px 0 54px; text-align:center;}
.rz-wl .eyebrow{display:inline-block; font-size:13px; font-weight:700; letter-spacing:4px; background:var(--grad); -webkit-background-clip:text; background-clip:text; color:transparent; margin-bottom:22px;}
.rz-wl h1{font-family:var(--serif); font-weight:400; font-size:clamp(52px,9vw,108px); line-height:.98; letter-spacing:-.5px; margin:0 auto; max-width:15ch; text-wrap:balance;}
.rz-wl h1 em{font-style:italic; background:var(--grad); -webkit-background-clip:text; background-clip:text; color:transparent;}
.rz-wl .sub{margin:26px auto 0; max-width:56ch; font-size:clamp(17px,2.2vw,21px); color:var(--muted); text-wrap:balance;}
.rz-wl .form{margin:40px auto 0; max-width:520px;}
.rz-wl .field{display:flex; gap:10px; background:var(--surface-solid); border:1px solid var(--line-strong); border-radius:14px; padding:8px;}
.rz-wl .field input{flex:1; background:transparent; border:0; outline:none; color:var(--ink); font-family:var(--sans); font-size:16px; padding:12px 14px; min-width:0;}
.rz-wl .field input::placeholder{color:var(--faint);}
.rz-wl .btn{font-family:var(--sans); font-weight:700; font-size:16px; white-space:nowrap; border:0; border-radius:10px; padding:13px 22px; color:#fff; cursor:pointer; background:var(--grad); box-shadow:0 10px 30px #737FEA44; transition:transform .12s,box-shadow .2s;}
.rz-wl .btn:hover{transform:translateY(-1px); box-shadow:0 14px 36px #737FEA66;}
.rz-wl .btn:disabled{opacity:.6; cursor:default; transform:none;}
.rz-wl .btn:focus-visible,.rz-wl .nav-cta:focus-visible,.rz-wl .field input:focus-visible{outline:2px solid var(--brand); outline-offset:3px;}
.rz-wl .note{margin-top:14px; font-size:14px; color:var(--faint);}
.rz-wl .note strong{color:var(--muted); font-weight:600;}
.rz-wl .thanks{margin-top:16px; font-size:17px; color:var(--ink);}
.rz-wl .err{margin-top:12px; font-size:14px; color:#ff9a9a;}
.rz-wl section{padding:62px 0; position:relative; z-index:1;}
.rz-wl .kicker{font-size:13px; font-weight:700; letter-spacing:3px; color:var(--brand); text-transform:uppercase;}
.rz-wl h2{font-family:var(--serif); font-weight:400; font-size:clamp(34px,5vw,54px); line-height:1.05; margin:12px 0 0; letter-spacing:-.3px; text-wrap:balance;}
.rz-wl h2 em{font-style:italic; color:var(--brand-2);}
.rz-wl .vs{display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-top:34px;}
.rz-wl .card{background:var(--surface); border:1px solid var(--line); border-radius:20px; padding:28px; backdrop-filter:blur(6px);}
.rz-wl .card h3{margin:0 0 16px; font-size:15px; font-weight:700; letter-spacing:1px; text-transform:uppercase;}
.rz-wl .card.bad h3{color:var(--faint);}
.rz-wl .card.good h3{background:var(--grad); -webkit-background-clip:text; background-clip:text; color:transparent;}
.rz-wl .card ul{margin:0; padding:0; list-style:none; display:flex; flex-direction:column; gap:12px;}
.rz-wl .card li{display:flex; gap:12px; align-items:flex-start; font-size:16px; color:var(--muted);}
.rz-wl .card.good li{color:var(--ink);}
.rz-wl .dot{flex:none; width:8px; height:8px; border-radius:50%; margin-top:9px;}
.rz-wl .bad .dot{background:#5a5470;}
.rz-wl .good .dot{background:var(--brand); box-shadow:0 0 10px var(--brand);}
.rz-wl .mods{display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-top:34px;}
.rz-wl .mod{background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:24px; transition:border-color .2s,transform .2s;}
.rz-wl .mod:hover{border-color:var(--brand); transform:translateY(-3px);}
.rz-wl .mod .m-ico{width:40px; height:40px; border-radius:11px; background:#737FEA1f; display:grid; place-items:center; margin-bottom:14px;}
.rz-wl .mod .m-ico span{width:14px; height:14px; border-radius:4px; background:var(--grad);}
.rz-wl .mod h4{margin:0 0 6px; font-size:19px; font-weight:700;}
.rz-wl .mod p{margin:0; font-size:15px; color:var(--muted);}
.rz-wl .aud{display:flex; flex-wrap:wrap; gap:12px; margin-top:30px;}
.rz-wl .chip{border:1px solid var(--line-strong); border-radius:999px; padding:12px 22px; font-size:16px; font-weight:600; color:var(--ink);}
.rz-wl .chip span{color:var(--brand-2);}
.rz-wl .final{text-align:center; background:linear-gradient(180deg,#14121f 0%,#0d0b16 100%); border:1px solid var(--line); border-radius:28px; padding:60px 28px; margin:20px 0 0;}
.rz-wl .final h2{margin-bottom:8px;}
.rz-wl .socials{display:flex; gap:22px; justify-content:center; margin-top:26px; font-size:16px; font-weight:600; flex-wrap:wrap;}
.rz-wl .socials a{text-decoration:none; color:var(--muted); transition:color .2s;}
.rz-wl .socials a:hover{color:var(--brand);}
.rz-wl footer{text-align:center; padding:44px 0 60px; color:var(--faint); font-size:14px; position:relative; z-index:1;}
@media (max-width:760px){
  .rz-wl .vs{grid-template-columns:1fr;}
  .rz-wl .mods{grid-template-columns:1fr;}
  .rz-wl .field{flex-direction:column;}
  .rz-wl .btn{width:100%;}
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
    return <p className="thanks">Thanks — you’re on the list. We’ll email your invite. ✨</p>;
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

export function Waitlist() {
  const contact = getContactEmail();
  return (
    <div className="rz-wl">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="glow" />
      <div className="grid-lines" />

      <main className="wrap">
        <nav>
          <div className="brand">
            <div className="mark">R</div> Ryzion
          </div>
          <a className="nav-cta" href="#waitlist">
            Join the waitlist
          </a>
        </nav>

        <header className="hero" id="waitlist">
          <div className="eyebrow">THE EVENT BUSINESS OS · FOR WEDDINGS &amp; EVERY EVENT</div>
          <h1>
            Run every event, <em>beautifully.</em>
          </h1>
          <p className="sub">
            Clients, proposals, invoices, invites, galleries, and your whole team — in one place.
            Stop running weddings across a dozen apps.
          </p>
          <WaitlistForm buttonLabel="Join the waitlist" />
          <p className="note">
            Be first in when we launch. <strong>No spam — just your invite.</strong>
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
                <li><span className="dot" /> Client chats scattered across WhatsApp and email</li>
                <li><span className="dot" /> Guest lists in four different spreadsheets</li>
                <li><span className="dot" /> Invoices chased manually at 11 PM</li>
                <li><span className="dot" /> Photos dumped in random Drive links</li>
                <li><span className="dot" /> Your team never on the same page</li>
              </ul>
            </div>
            <div className="card good">
              <h3>With Ryzion</h3>
              <ul>
                <li><span className="dot" /> Every client and event in one profile</li>
                <li><span className="dot" /> Invites &amp; guest RSVPs tracked in one place</li>
                <li><span className="dot" /> Invoices sent, tracked, and paid online</li>
                <li><span className="dot" /> Beautiful galleries clients love to share</li>
                <li><span className="dot" /> Your whole team in sync, by role</li>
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
            <div className="chip">Wedding <span>planners</span></div>
            <div className="chip">Photography <span>studios</span></div>
            <div className="chip"><span>Videographers</span></div>
            <div className="chip"><span>Decorators</span></div>
            <div className="chip">Creative <span>agencies</span></div>
            <div className="chip">Event <span>teams</span></div>
          </div>
        </section>

        <section>
          <div className="final">
            <div className="eyebrow">LAUNCHING SOON</div>
            <h2>Be first in line.</h2>
            <p className="sub" style={{ marginTop: 14 }}>
              Join the waitlist and get early access — plus founder pricing when we open the doors.
            </p>
            <WaitlistForm buttonLabel="Get early access" />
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

        <footer>Ryzion — the operating system for your event business. © 2026</footer>
      </main>
    </div>
  );
}
