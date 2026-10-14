import { getContactEmail, getRootDomain } from "./env";

/**
 * Server-side transactional email via ZeptoMail (Zoho CPaaS, paid from Zoho credits), over its
 * REST API so we pull in no SDK.
 *
 * Everything here is best-effort: if ZEPTOMAIL_API_KEY is unset (local dev) or a send fails, we log and
 * return { ok:false } — we never throw, so a caller can fire a confirmation without risking the
 * primary action (a stored waitlist row, a created account).
 *
 * Setup (one-time, done by the operator, not in code):
 *   1. In Zoho CPaaS → Email, verify ryzionos.com and create one Mail Agent per environment
 *      (ryzion-prod / ryzion-test / ryzion-dev), each allowed to send as noreply@ryzionos.com.
 *   2. Set ZEPTOMAIL_API_KEY on each Vercel environment to that agent's API key (with or without
 *      the `Zoho-enczapikey ` prefix). Optionally set EMAIL_FROM (`Name <addr>`) to override the
 *      default `Ryzion OS <noreply@ryzionos.com>`; the address must be an allowed sender address.
 *
 * Supabase auth mail (OTP, reset) does NOT go through here — it uses each Supabase project's
 * custom SMTP setting (smtp.zeptomail.com:587, user `emailapikey`, the agent's SMTP password).
 */

const ZEPTOMAIL_ENDPOINT = process.env.ZEPTOMAIL_API_URL || "https://cpaas.zoho.com/v1.1/email";

type SendOpts = { to: string; subject: string; html: string; replyTo?: string };

/** `Ryzion OS <noreply@x.com>` → { name, address }; a bare address has no name. */
export function parseMailbox(value: string): { address: string; name?: string } {
  const m = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (!m) return { address: value.trim() };
  const name = m[1].replace(/^"|"$/g, "").trim();
  return name ? { address: m[2].trim(), name } : { address: m[2].trim() };
}

/** Accepts the key as copied from the dashboard (`Zoho-enczapikey xxx`) or just the bare key. */
export function zeptoAuthHeader(key: string): string {
  const k = key.trim();
  return /^Zoho-enczapikey\s/i.test(k) ? k : `Zoho-enczapikey ${k}`;
}

export async function sendEmail(opts: SendOpts): Promise<{ ok: boolean }> {
  // From is send-only (noreply); humans reach us via reply-to = hello@ (the one real mailbox).
  const from = process.env.EMAIL_FROM || `Ryzion OS <noreply@${getRootDomain()}>`;
  const replyTo = opts.replyTo || getContactEmail();

  const zeptoKey = process.env.ZEPTOMAIL_API_KEY;
  if (zeptoKey) return sendViaZeptoMail(zeptoKey, from, replyTo, opts);

  console.warn(`[email] ZEPTOMAIL_API_KEY unset — not sending "${opts.subject}" to ${opts.to}`);
  return { ok: false };
}

async function sendViaZeptoMail(
  key: string,
  from: string,
  replyTo: string,
  opts: SendOpts,
): Promise<{ ok: boolean }> {
  try {
    const res = await fetch(ZEPTOMAIL_ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: zeptoAuthHeader(key),
      },
      body: JSON.stringify({
        from: parseMailbox(from),
        to: [{ email_address: { address: opts.to } }],
        reply_to: [parseMailbox(replyTo)],
        subject: opts.subject,
        htmlbody: opts.html,
        // Transactional mail: no open/click tracking (rewritten links hurt deliverability).
        track_opens: false,
        track_clicks: false,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(
        `[email] ZeptoMail ${res.status} sending to ${opts.to}: ${detail.slice(0, 300)}`,
      );
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error(`[email] ZeptoMail threw sending to ${opts.to}:`, err);
    return { ok: false };
  }
}

/** Branded "you're on the list" confirmation for a new waitlist signup. */
export async function sendWaitlistConfirmation(to: string): Promise<{ ok: boolean }> {
  return sendEmail({
    to,
    subject: "You’re on the Ryzion OS waitlist",
    html: waitlistConfirmationHtml(),
  });
}

/**
 * Branded welcome sent the moment a new customer finishes onboarding. A welcome is
 * transactional (the user just signed up and expects it), so it rides ZeptoMail — immediate and
 * free — rather than Zoho Campaigns (whose automation needs a paid plan). Campaigns still holds the
 * marketing audience for later broadcasts. `name` is the full name; we greet with the first word.
 */
export async function sendWelcomeEmail(to: string, name?: string): Promise<{ ok: boolean }> {
  const first = (name ?? "").trim().split(/\s+/)[0] || "";
  return sendEmail({
    to,
    subject: "Welcome to Ryzion OS 👋",
    html: welcomeEmailHtml(first),
  });
}

/**
 * Inline-styled HTML email (email clients ignore <style>/external CSS). Light background for
 * deliverability and readability; brand indigo #4A5BE0 as the single accent (Primary 500 is fine
 * on light per the guidelines). Kept deliberately simple and text-forward.
 */
function waitlistConfirmationHtml(): string {
  const contact = getContactEmail();
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f7f8fa;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">You’re on the Ryzion OS waitlist — we’ll email you the moment early access opens.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f8fa;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;">
          <tr><td style="padding:28px 32px 0;">
            <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#14174D;">Ryzion&nbsp;OS</span>
          </td></tr>
          <tr><td style="padding:16px 32px 0;">
            <h1 style="margin:0;font-size:26px;line-height:1.2;font-weight:700;color:#111827;letter-spacing:-0.02em;">You’re on the list.</h1>
          </td></tr>
          <tr><td style="padding:14px 32px 0;">
            <p style="margin:0;font-size:15px;line-height:1.6;color:#4b5563;">
              Thanks for joining the Ryzion&nbsp;OS waitlist. We’re building one place to run your
              whole event business — clients, proposals, invoices, invites, galleries and your team.
            </p>
            <p style="margin:14px 0 0;font-size:15px;line-height:1.6;color:#4b5563;">
              We’ll email you the moment early access opens — plus founder pricing when we open the
              doors. No spam in between.
            </p>
          </td></tr>
          <tr><td style="padding:24px 32px 28px;">
            <p style="margin:0;font-size:14px;line-height:1.6;color:#6b7280;">
              Questions? Just reply to this email or write to
              <a href="mailto:${contact}" style="color:#4A5BE0;text-decoration:none;">${contact}</a>.
            </p>
            <p style="margin:16px 0 0;font-size:13px;color:#9ca3af;">— The Ryzion&nbsp;OS team</p>
          </td></tr>
        </table>
        <p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;">
          You received this because you joined the waitlist at ryzionos.com.
        </p>
      </td></tr>
    </table>
  </body>
</html>`;
}

/**
 * Onboarding welcome. Same inline-styled, light-background approach as the waitlist email; brand
 * indigo #4A5BE0 accent, numbered first-steps, a dashboard CTA. `first` is the greeting name (may be
 * empty — then we fall back to "there").
 */
function welcomeEmailHtml(first: string): string {
  const contact = getContactEmail();
  const domain = getRootDomain();
  const greetName = first || "there";
  const num = (n: string) =>
    `<div style="width:26px;height:26px;border-radius:999px;background:#4A5BE0;color:#ffffff;font-size:13px;font-weight:700;text-align:center;line-height:26px;">${n}</div>`;
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f7f8fa;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Welcome to Ryzion OS — here's how to get your studio set up in minutes.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f8fa;padding:32px 16px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;">
          <tr><td style="padding:28px 32px 0;">
            <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#14174D;">Ryzion&nbsp;OS</span>
          </td></tr>
          <tr><td style="padding:18px 32px 0;">
            <h1 style="margin:0;font-size:26px;line-height:1.2;font-weight:700;color:#111827;letter-spacing:-0.02em;">Welcome to Ryzion&nbsp;OS 👋</h1>
          </td></tr>
          <tr><td style="padding:14px 32px 0;">
            <p style="margin:0;font-size:15px;line-height:1.6;color:#4b5563;">
              Hi ${greetName}, you're in. Ryzion&nbsp;OS is one place to run your whole event business —
              clients, proposals, invoices, invites, galleries and your team, all working together.
            </p>
            <p style="margin:14px 0 0;font-size:15px;line-height:1.6;color:#4b5563;">Three quick things to get going:</p>
          </td></tr>
          <tr><td style="padding:16px 32px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td width="36" valign="top" style="padding:0 0 14px;">${num("1")}</td>
                <td valign="top" style="padding:0 0 14px;">
                  <div style="font-size:15px;font-weight:600;color:#111827;line-height:1.5;">Set up your studio</div>
                  <div style="font-size:14px;color:#6b7280;line-height:1.5;">Add your business details and brand so everything you send looks like you.</div>
                </td>
              </tr>
              <tr>
                <td width="36" valign="top" style="padding:0 0 14px;">${num("2")}</td>
                <td valign="top" style="padding:0 0 14px;">
                  <div style="font-size:15px;font-weight:600;color:#111827;line-height:1.5;">Add your first client &amp; project</div>
                  <div style="font-size:14px;color:#6b7280;line-height:1.5;">Start a booking and watch the pipeline do the work.</div>
                </td>
              </tr>
              <tr>
                <td width="36" valign="top">${num("3")}</td>
                <td valign="top">
                  <div style="font-size:15px;font-weight:600;color:#111827;line-height:1.5;">Create a gallery or proposal</div>
                  <div style="font-size:14px;color:#6b7280;line-height:1.5;">The fastest way to feel the difference Ryzion&nbsp;OS makes.</div>
                </td>
              </tr>
            </table>
          </td></tr>
          <tr><td style="padding:26px 32px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:#4A5BE0;">
              <a href="https://app.${domain}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">Open your dashboard →</a>
            </td></tr></table>
          </td></tr>
          <tr><td style="padding:26px 32px 28px;">
            <p style="margin:0;font-size:14px;line-height:1.6;color:#6b7280;">
              Stuck or have a question? Hit <strong style="color:#4b5563;">Help&nbsp;&amp;&nbsp;support</strong> inside the app,
              or just reply to this email — a real person (us) will get back to you, usually within one business day.
            </p>
            <p style="margin:16px 0 0;font-size:14px;line-height:1.6;color:#4b5563;">Glad you're here. Let's build. 🚀</p>
            <p style="margin:12px 0 0;font-size:13px;color:#9ca3af;">— The Ryzion&nbsp;OS team</p>
          </td></tr>
        </table>
        <p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#9ca3af;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;">
          You're receiving this because you created a Ryzion&nbsp;OS account at ${domain}. Questions? <a href="mailto:${contact}" style="color:#9ca3af;">${contact}</a>
        </p>
      </td></tr>
    </table>
  </body>
</html>`;
}
