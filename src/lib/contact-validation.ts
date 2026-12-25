/**
 * Checks for the contact details a studio types once and then prints on proposals, invoices
 * and the client portal. Settings and Team accepted anything ("abc-not-a-phone", "not a url",
 * "not-an-email") (QA 25 Dec, ISSUE-073). Shared by the forms and the server functions.
 */

/** Digits, spaces, + ( ) - . only, with 7 to 15 digits (the ITU limit). */
export function phoneProblem(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (!/^[+\d\s().-]+$/.test(v) || (v.match(/\+/g)?.length ?? 0) > 1 || /\+/.test(v.slice(1)))
    return "Use digits only, like +91 98765 43210.";
  const digits = v.replace(/\D/g, "").length;
  if (digits < 7 || digits > 15) return "That doesn't look like a full phone number.";
  return null;
}

/** "studio.com" → "https://studio.com"; leaves a full http(s) URL alone. */
export function normalizeWebsite(value: string): string {
  const v = value.trim();
  if (!v) return v;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

export function websiteProblem(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (/\s/.test(v)) return "A web address can't contain spaces, like studio.com.";
  try {
    const url = new URL(normalizeWebsite(v));
    if (!/^https?:$/.test(url.protocol)) return "Use a web address like studio.com.";
    // Needs a dot and a 2+ letter ending: "studio.com", not "studio" or "localhost".
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(url.hostname))
      return "Use a web address like studio.com.";
    return null;
  } catch {
    return "Use a web address like studio.com.";
  }
}

export function emailProblem(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v))
    return "Enter a full email address, like name@studio.com.";
  return null;
}
