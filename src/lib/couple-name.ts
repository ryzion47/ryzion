/**
 * Couple names, as invitation_accounts stores them (bride_name / groom_name).
 *
 * Four places split a couple's display name into the two partners, each with its own copy of
 * the rules, and none knew "×". "Lakshmi × Arvind" fell through to the split-at-first-space
 * fallback and stored the groom as "× Arvind", so the console listed "Lakshmi & × Arvind"
 * (QA 31 Dec, ISSUE-107). The proposal-signing path didn't even split on "&".
 */

// Symbols that never appear inside a name: split on them however they are spaced.
// Words need spaces around them, or "Alexandra" would split at its "x" and "and".
const SEPARATOR = /\s*[&×✕+/]\s*|\s+(?:and|x|weds)\s+/i;

// A separator left at either end of a name, e.g. the groom "× Arvind" stored before this fix.
const LEADING_SEPARATOR = /^\s*(?:[&×✕+/]\s*|(?:and|x|weds)\s+)/i;
const TRAILING_SEPARATOR = /\s*[&×✕+/]\s*$/;

/** Strips a separator stuck to either end of one partner's name. */
export function cleanPartnerName(name: string | null | undefined): string {
  return (name ?? "")
    .replace(LEADING_SEPARATOR, "")
    .replace(TRAILING_SEPARATOR, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits "Priya & Rahul", "Lakshmi × Arvind", "Asha and Dev" or "Meera weds Kabir" into the two
 * partners. With no separator, `splitOnSpace` (the default, what the server paths always did)
 * treats the first word as the bride and the rest as the groom; without it the whole name is the
 * bride and the groom stays "Groom".
 */
export function splitCoupleName(
  raw: string | null | undefined,
  opts: { splitOnSpace?: boolean } = {},
): { bride: string; groom: string } {
  const splitOnSpace = opts.splitOnSpace ?? true;
  const clean = cleanPartnerName(raw);
  if (!clean) return { bride: "Bride", groom: "Groom" };

  const m = SEPARATOR.exec(clean);
  if (m && m.index > 0) {
    const bride = clean.slice(0, m.index).trim();
    const groom = cleanPartnerName(clean.slice(m.index + m[0].length));
    return { bride: bride || "Bride", groom: groom || "Groom" };
  }

  if (splitOnSpace) {
    const firstSpace = clean.indexOf(" ");
    if (firstSpace !== -1) {
      return {
        bride: clean.slice(0, firstSpace).trim() || "Bride",
        groom: clean.slice(firstSpace + 1).trim() || "Groom",
      };
    }
  }
  return { bride: clean, groom: "Groom" };
}

/** "Lakshmi & Arvind" for display, dropping an empty side rather than showing "Asha & ". */
export function coupleLabel(bride: string | null | undefined, groom: string | null | undefined) {
  const parts = [cleanPartnerName(bride), cleanPartnerName(groom)].filter(Boolean);
  return parts.length ? parts.join(" & ") : "Bride & Groom";
}
