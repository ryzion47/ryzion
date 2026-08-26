import { getContactEmail, getRootDomain } from "./env";

/**
 * Server-side transactional email via Resend (https://resend.com), over its REST API so we pull in
 * no SDK. Everything here is best-effort: if RESEND_API_KEY is unset (dev, or before the domain is
 * verified) or a send fails, we log and return { ok:false } — we never throw, so a caller can fire
 * a confirmation without risking the primary action (a stored waitlist row, a created account).
 *
 * Setup (one-time, done by the operator, not in code):
 *   1. Create a Resend account, verify the sending domain (ryzionos.com) — add the SPF/DKIM DNS
 *      records Resend shows you.
 *   2. Set RESEND_API_KEY on the Vercel project(s). Optionally set EMAIL_FROM to override the
 *      default `Ryzion OS <hello@ryzionos.com>`.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ ok: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn(`[email] RESEND_API_KEY unset — not sending "${opts.subject}" to ${opts.to}`);
    return { ok: false };
  }
  // From is send-only (noreply); humans reach us via reply_to = hello@ (the one real mailbox).
  // On an env whose verified sending domain is a subdomain (e.g. test.ryzionos.com), EMAIL_FROM
  // must be set to a from on THAT domain, since Resend only sends from a verified domain.
  const from = process.env.EMAIL_FROM || `Ryzion OS <noreply@${getRootDomain()}>`;
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        reply_to: opts.replyTo || getContactEmail(),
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
