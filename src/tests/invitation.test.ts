/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi } from "vitest";

// Mock TanStack Start server function builder
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: vi.fn().mockImplementation(() => {
      let validator: any = null;
      const builder = {
        middleware: vi.fn().mockImplementation(() => builder),
        validator: vi.fn().mockImplementation((val) => {
          validator = val;
          return builder;
        }),
        handler: vi.fn().mockImplementation((handlerFn) => {
          const fn = async (args: any) => {
            let payload = args;
            if (args && typeof args === "object" && "data" in args) {
              payload = args.data;
            }
            if (validator) {
              validator(payload);
            }
            return handlerFn({
              data: payload,
              context: { userId: "mock-user-id" },
            });
          };
          return fn;
        }),
      };
      return builder;
    }),
  };
});

// Mock Supabase Admin Client
const mockSingle = vi.fn();
/**
 * Optional per-test override for `.or(...).limit(n)` lookups (slug ownership, public site
 * resolution, RSVP). Resolve it once with `{ data: rows }` to control the next lookup; left alone,
 * lookups fall back to the TAKEN_SLUGS fixture below.
 */
const mockRows = vi.fn();
/** URLs another account already holds, so suggestion lists must skip them. */
const TAKEN_SLUGS = ["test-slug-2026", "test-slug-2"];
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: vi.fn().mockImplementation(() => {
      let orFilter = "";
      const queryBuilder: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        or: vi.fn().mockImplementation((filter: string) => {
          orFilter = filter;
          return queryBuilder;
        }),
        limit: vi.fn().mockImplementation(async () => {
          const override = await mockRows(orFilter);
          if (override) return override;
          const taken = TAKEN_SLUGS.find((s) => new RegExp(`\\.eq\\.${s}(,|$)`).test(orFilter));
          return {
            data: taken ? [{ user_id: "other-user-id", public_slug: taken, slug: taken }] : [],
            error: null,
          };
        }),
        in: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        maybeSingle: mockSingle,
        single: vi.fn().mockResolvedValue({ data: { id: "mock-id" }, error: null }),
        insert: vi.fn().mockImplementation(() => queryBuilder),
        update: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        then: vi.fn().mockImplementation((resolve) =>
          resolve({
            data: [{ public_slug: "test-slug-2026" }, { public_slug: "test-slug-2" }],
            error: null,
          }),
        ),
      };
      return queryBuilder;
    }),
  },
}));

import {
  cleanSlug,
  validateSlug,
  checkSlugAvailability,
  selectInvitationTemplate,
  getInvitationGuests,
  addInvitationGuest,
  deleteInvitationGuest,
  submitWeddingRsvp,
  getWeddingGuestForRsvp,
} from "../lib/invitation.functions";

describe("Invitation Website Identity & URL Slug Tests", () => {
  describe("cleanSlug formatting utility", () => {
    test("lowercases and trims", () => {
      expect(cleanSlug("  Asha-Rohan  ")).toBe("asha-rohan");
    });

    test("replaces special characters and spaces with hyphens", () => {
      expect(cleanSlug("asha & rohan's wedding")).toBe("asha-rohan-s-wedding");
    });

    test("collapses consecutive hyphens", () => {
      expect(cleanSlug("asha---rohan")).toBe("asha-rohan");
    });

    test("removes leading/trailing hyphens", () => {
      expect(cleanSlug("-asha-rohan-")).toBe("asha-rohan");
    });

    test("limits to 50 characters", () => {
      const longSlug = "a".repeat(60);
      expect(cleanSlug(longSlug)).toHaveLength(50);
    });
  });

  describe("validateSlug rules", () => {
    test("allows valid slugs", () => {
      expect(validateSlug("asha-rohan")).toEqual({ ok: true });
      expect(validateSlug("wedding2026")).toEqual({ ok: true });
    });

    test("rejects short slugs (< 3 characters)", () => {
      const res = validateSlug("as");
      expect(res.ok).toBe(false);
      expect(res.error).toContain("at least 3 characters");
    });

    test("rejects reserved words", () => {
      const res = validateSlug("admin");
      expect(res.ok).toBe(false);
      expect(res.error).toContain("reserved word");
    });

    test("rejects invalid characters/boundaries", () => {
      const res = validateSlug("-invalid-start");
      expect(res.ok).toBe(false);
      expect(res.error).toContain("start and end with a letter or number");
    });
  });

  describe("checkSlugAvailability check with suggestions", () => {
    test("returns available true if no existing user has taken it", async () => {
      const res = await checkSlugAvailability({ data: { slug: "new-couple" } });
      expect(res.available).toBe(true);
      expect(res.error).toBeNull();
    });

    test("returns available false and provides alternatives if slug is taken", async () => {
      // Mock existing account found (taken by another user)
      mockRows.mockResolvedValueOnce({
        data: [{ id: "existing-id", user_id: "other-user-id", public_slug: "test-slug" }],
        error: null,
      });

      const res = await checkSlugAvailability({ data: { slug: "test-slug" } });
      expect(res.available).toBe(false);
      expect(res.error).toBe("This URL is already taken.");
      expect(res.suggestions).toBeDefined();
      expect(res.suggestions.length).toBeGreaterThan(0);
      // Suggestions should not include mock taken items "test-slug-2026" or "test-slug-2"
      expect(res.suggestions).not.toContain("test-slug-2026");
      expect(res.suggestions).not.toContain("test-slug-2");
    });
  });

  describe("selectInvitationTemplate server action", () => {
    test("succeeds and returns selected template ID", async () => {
      const res = await selectInvitationTemplate({ data: { templateId: "tpl-minimal-wedding" } });
      expect(res.ok).toBe(true);
      expect(res.templateId).toBe("tpl-minimal-wedding");
    });

    test("rejects a design that doesn't exist (M12)", async () => {
      await expect(selectInvitationTemplate({ data: { templateId: "classic" } })).rejects.toThrow(
        "That design isn't available.",
      );
    });
  });

  describe("BUG-0009 Template Engine Data Integrity Tests", () => {
    test("applyTemplateToDocument preserves user invitation content (Priya & Rahul) when switching templates", async () => {
      const { applyTemplateToDocument, WEBSITE_TEMPLATES, createDocumentForAccount } =
        await import("../lib/builder-types");

      // User's custom invitation document
      const userDoc = createDocumentForAccount({
        bride_name: "Priya",
        groom_name: "Rahul",
        event_date: "2026-12-15",
        venue_address: "Taj Lake Palace, Udaipur",
      });

      const heroSecBefore = userDoc.sections.find((s) => s.type === "HERO");
      expect(heroSecBefore?.data.nameA).toBe("Priya");
      expect(heroSecBefore?.data.nameB).toBe("Rahul");

      // Switch to Minimal Editorial template
      const minimalTpl = WEBSITE_TEMPLATES.find((t) => t.id === "tpl-minimal-wedding")!;
      const switchedDoc = applyTemplateToDocument(userDoc, minimalTpl);

      const heroSecAfter = switchedDoc.sections.find((s) => s.type === "HERO");
      expect(heroSecAfter?.data.nameA).toBe("Priya");
      expect(heroSecAfter?.data.nameB).toBe("Rahul");
      expect(switchedDoc.theme.preset).toBe("minimal-white");
    });

    test("DEFAULT_CONTENT uses generic placeholders and never outputs demo names Asha/Rohan", async () => {
      const { DEFAULT_CONTENT } = await import("../lib/builder-types");
      expect(DEFAULT_CONTENT.HERO.nameA).toBe("Bride");
      expect(DEFAULT_CONTENT.HERO.nameB).toBe("Groom");
      expect(DEFAULT_CONTENT.HERO.dateLabel).toBe("Select Wedding Date");
      expect(DEFAULT_CONTENT.HERO.venueLine).toBe("Enter Venue");
      expect(DEFAULT_CONTENT.FOOTER.hashtag).toBe("#YourWedding");
    });
  });

  describe("Wedding Guest List & RSVP Server Functions Tests", () => {
    vi.mocked(mockSingle).mockResolvedValue({
      data: { id: "mock-id", name: "mock-id", rsvp_status: "Going" },
      error: null,
    });

    test("getInvitationGuests resolves guests successfully", async () => {
      const res = await getInvitationGuests();
      expect(Array.isArray(res)).toBe(true);
    });

    test("addInvitationGuest resolves and inserts guest successfully", async () => {
      const res = await addInvitationGuest({
        data: {
          name: "Rijk Riyaz",
          email: "riyaz@ryzion.com",
          side: "Bride",
          rsvpStatus: "Going",
        },
      });
      expect(res).toBeDefined();
      expect(res.id).toBe("mock-id");
    });

    test("deleteInvitationGuest resolves successfully", async () => {
      const res = await deleteInvitationGuest({ data: { id: "guest-123" } });
      expect(res.success).toBe(true);
    });

    test("getWeddingGuestForRsvp fetches guest info successfully", async () => {
      const res = await getWeddingGuestForRsvp({ data: { guestId: "guest-123" } });
      expect(res?.name).toBe("mock-id");
    });

    test("submitWeddingRsvp records public guest RSVP response successfully", async () => {
      mockRows.mockResolvedValueOnce({
        data: [{ id: "mock-id", public_slug: "asha-rohan", slug: "asha-rohan" }],
        error: null,
      });
      const res = await submitWeddingRsvp({
        data: {
          slug: "asha-rohan",
          status: "ACCEPTED",
          foodPreference: "VEG",
          notes: "Congrats!",
        },
      });
      expect(res.success).toBe(true);
    });
  });
});
