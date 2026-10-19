/**
 * Turns an editor document into what a guest actually sees on the live site.
 *
 * The builder seeds every section with fill-me defaults ("Enter Venue", "Hotel Name",
 * "Tell your story...", a sample 10 AM schedule, a parking FAQ). Those are useful prompts while
 * editing, but printed on a published invitation they read as an unfinished, auto-generated page.
 * This strips any value that is still a placeholder, drops list items left with nothing real in
 * them, and hides sections that are untouched defaults or end up empty.
 *
 * Only the public route calls this. The editor keeps rendering the raw document, so the prompts
 * stay visible while the couple is still filling things in. It never mutates its input.
 */
import {
  DEFAULT_CONTENT,
  readEventSlots,
  roleFromLabel,
  type BuilderDocument,
  type BuilderSection,
} from "./builder-types";

/** Exact default values that are prompts rather than content. */
const PLACEHOLDER_VALUES = new Set(
  [
    "Enter Venue",
    "Enter Address",
    "City",
    "Enter Parent Names",
    "Tell your story...",
    "Hotel Name",
    "Enter Phone",
    "Nearest airport details...",
    "Nearest railway station details...",
    "Family Member",
    "Relation",
    "Contact Person",
    "Enter Contact Details",
    "Select Date",
    "Select Deadline",
    "Select Wedding Date",
    "yourname@upi",
    "#YourWedding",
    // A demo venue an older editor load used to inject as a fallback.
    "The Leela Palace, Bengaluru",
  ].map((v) => v.toLowerCase()),
);

/**
 * True for a value that should never reach a guest: blank, a known prompt, an event-type prompt
 * built as "Enter <field>" / "Select <field>" (see getEventPlaceholders), or a trailing-ellipsis
 * "type here…" hint.
 */
export function isPlaceholderValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  const t = value.trim();
  if (!t) return true;
  if (PLACEHOLDER_VALUES.has(t.toLowerCase())) return true;
  if (/^(enter|select)\s/i.test(t)) return true;
  if (/(\.\.\.|…)$/.test(t)) return true;
  return false;
}

/** The value, or "" when it is still a placeholder. */
const real = (v: unknown): string => (isPlaceholderValue(v) ? "" : String(v).trim());

/**
 * Sections whose meaning is the feature itself (the RSVP form, the blessing wall, the footer,
 * the hero). They stay even if their copy was never edited; their placeholder fields are still
 * cleaned below.
 */
const ALWAYS_KEEP = new Set(["HERO", "RSVP", "BLESSINGS", "FOOTER"]);

function isUntouchedDefault(section: BuilderSection): boolean {
  const def = DEFAULT_CONTENT[section.type];
  if (!def) return false;
  return JSON.stringify(section.data ?? {}) === JSON.stringify(def);
}

type D = Record<string, any>;

/**
 * Sample list items the builder seeds (the 10 AM "Welcome Guests" schedule, the parking FAQ).
 * Whole-section comparison isn't enough to catch them: template-built sections carry extra keys,
 * so a never-edited section rarely equals DEFAULT_CONTENT exactly. Compare item by item instead.
 */
const DEFAULT_SCHEDULE_ITEMS = DEFAULT_CONTENT.SCHEDULE.days.flatMap((d: D) => d.items ?? []);
const DEFAULT_FAQ_ITEMS = DEFAULT_CONTENT.FAQ.items as D[];
const DEFAULT_EVENT = DEFAULT_CONTENT.EVENTS.items[0] as D;

const sameOn = (a: D, b: D, keys: string[]) =>
  keys.every((k) => String(a?.[k] ?? "").trim() === String(b?.[k] ?? "").trim());

/** Whether an event's only timing is the seeded "10:00 AM" — as a legacy `time` or one bare slot. */
function hasOnlyDefaultTime(e: D): boolean {
  const slots = readEventSlots(e);
  return (
    slots.length === 1 &&
    !slots[0]!.label.trim() &&
    slots[0]!.time.trim() === String(DEFAULT_EVENT.time ?? "").trim()
  );
}

/** Returns cleaned data, or null when the section has nothing real left to show. */
function cleanSection(type: string, input: D): D | null {
  const data: D = JSON.parse(JSON.stringify(input ?? {}));

  switch (type) {
    case "HERO":
      data.dateLabel = real(data.dateLabel);
      data.venueLine = real(data.venueLine);
      return data;

    case "COUNTDOWN":
      return real(data.target) ? data : null;

    case "COUPLE": {
      data.people = (data.people ?? [])
        // Sites created before roleFromLabel stored the form label ("Bride Name") as the role.
        .map((p: D) => ({ ...p, bio: real(p.bio), role: roleFromLabel(String(p.role ?? "")) }))
        .filter((p: D) => real(p.name));
      return data.people.length ? data : null;
    }

    case "STORY": {
      data.chapters = (data.chapters ?? [])
        .map((c: D) => ({ ...c, text: real(c.text) }))
        .filter((c: D) => c.text);
      return data.chapters.length ? data : null;
    }

    case "PARENTS": {
      data.sides = (data.sides ?? []).filter((s: D) => real(s.names));
      return data.sides.length ? data : null;
    }

    case "FAMILY": {
      data.groups = (data.groups ?? [])
        .map((g: D) => ({
          ...g,
          members: (g.members ?? [])
            .filter((m: D) => real(m.name))
            .map((m: D) => ({ ...m, relation: real(m.relation) })),
        }))
        .filter((g: D) => g.members.length);
      return data.groups.length ? data : null;
    }

    case "EVENTS": {
      data.items = (data.items ?? [])
        .map((e: D) => {
          const out: D = { ...e, date: real(e.date), time: real(e.time), venue: real(e.venue) };
          // Named time slots: a slot left without a time is an unfilled editor row ("Julwa" with
          // nothing after it), so it goes; a placeholder label is blanked. Free text such as
          // "Baad Maghrib" or "–" is the couple's own answer and stays.
          if (Array.isArray(e.slots)) {
            out.slots = readEventSlots(e)
              .map((s) => ({ label: real(s.label), time: real(s.time) }))
              .filter((s) => s.time);
          }
          // The seeded "Wedding Ceremony · 10:00 AM · Traditional" often gets a real date synced
          // in from the account while its time and dress code were never chosen. Keep the event
          // and its date; drop the invented details. (The seeded time may have been carried into
          // a single unlabelled slot by the editor.)
          if (sameOn(e, DEFAULT_EVENT, ["name", "dressCode"]) && hasOnlyDefaultTime(e)) {
            out.time = "";
            out.dressCode = "";
            if (Array.isArray(e.slots)) out.slots = [];
          }
          return out;
        })
        // The seeded event with no real date or venue is just a name on a card — never filled in.
        .filter(
          (e: D) => real(e.name) && !(sameOn(e, DEFAULT_EVENT, ["name"]) && !e.date && !e.venue),
        );
      return data.items.length ? data : null;
    }

    case "SCHEDULE": {
      data.days = (data.days ?? [])
        .map((d: D) => ({
          ...d,
          items: (d.items ?? []).filter(
            (it: D) =>
              real(it.title) &&
              !DEFAULT_SCHEDULE_ITEMS.some((def: D) => sameOn(it, def, ["time", "title"])),
          ),
        }))
        .filter((d: D) => d.items.length);
      return data.days.length ? data : null;
    }

    case "VENUE": {
      data.name = real(data.name);
      data.city = real(data.city);
      data.address = real(data.address);
      return data.name || data.address ? data : null;
    }

    case "MAP":
      return real(data.embedQuery) ? data : null;

    case "ACCOMMODATION": {
      data.hotels = (data.hotels ?? [])
        .filter((h: D) => real(h.name))
        .map((h: D) => ({ ...h, phone: real(h.phone) }));
      return data.hotels.length ? data : null;
    }

    case "TRAVEL": {
      data.tips = (data.tips ?? []).filter((t: D) => real(t.text));
      return data.tips.length ? data : null;
    }

    case "GALLERY":
      return (data.images ?? []).length ? data : null;

    case "VIDEOS": {
      data.items = (data.items ?? []).filter((v: D) => real(v.url));
      return data.items.length ? data : null;
    }

    case "GIFTS": {
      data.links = (data.links ?? []).filter((l: D) => real(l.url));
      return data.links.length ? data : null;
    }

    case "UPI_QR":
      return real(data.upiId) || real(data.qrImage) ? data : null;

    case "FAQ": {
      data.items = (data.items ?? []).filter(
        (q: D) =>
          real(q.q) && real(q.a) && !DEFAULT_FAQ_ITEMS.some((def) => sameOn(q, def, ["q", "a"])),
      );
      return data.items.length ? data : null;
    }

    case "CONTACT": {
      data.people = (data.people ?? []).filter((p: D) => real(p.name) && real(p.phone));
      return data.people.length ? data : null;
    }

    case "RSVP":
      data.deadline = real(data.deadline);
      return data;

    case "FOOTER":
      data.hashtag = real(data.hashtag);
      return data;

    default:
      return data;
  }
}

export function toPublishedDocument(doc: BuilderDocument): BuilderDocument {
  const sections = (doc.sections ?? []).map((section) => {
    if (!section.isVisible) return section;
    if (!ALWAYS_KEEP.has(section.type) && isUntouchedDefault(section)) {
      return { ...section, isVisible: false };
    }
    const cleaned = cleanSection(section.type, section.data as D);
    if (!cleaned) return { ...section, isVisible: false };
    return { ...section, data: cleaned };
  });
  return { ...doc, sections };
}
