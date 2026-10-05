import { getContactEmail, getRootDomain } from "./env";

/**
 * Server-side transactional email over plain REST (no SDK). Two transports, picked by env:
 *
 *   - ZeptoMail (Zoho CPaaS) when ZEPTOMAIL_API_KEY is set — the primary, paid from Zoho credits.
 *   - Resend when only RESEND_API_KEY is set — kept as a fallback while the ZeptoMail keys roll
 *     out per environment; remove once every env sends via ZeptoMail.
 *
 * Everything here is best-effort: if neither key is set (local dev) or a send fails, we log and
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
const RESEND_ENDPOINT = "https://api.resend.com/emails";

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

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) return sendViaResend(resendKey, from, replyTo, opts);

  console.warn(
    `[email] no ZEPTOMAIL_API_KEY / RESEND_API_KEY — not sending "${opts.subject}" to ${opts.to}`,
  );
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

async function sendViaResend(
  key: string,
  from: string,
  replyTo: string,
  opts: SendOpts,
): Promise<{ ok: boolean }> {
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        reply_to: replyTo,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`[email] Resend ${res.status} sending to ${opts.to}: ${detail.slice(0, 300)}`);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error(`[email] Resend threw sending to ${opts.to}:`, err);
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
