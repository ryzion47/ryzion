import { describe, it, expect } from "vitest";
import {
  normalizePortfolioSlug,
  validatePortfolioSlug,
  suggestPortfolioSlug,
  RESERVED_PORTFOLIO_SLUGS,
  PORTFOLIO_SLUG_MAX,
} from "@/lib/portfolio-slug";

describe("portfolio slug — normalization", () => {
  it("lowercases, turns spaces/underscores into hyphens, drops junk", () => {
    expect(normalizePortfolioSlug("Anjali Photography")).toBe("anjali-photography");
    expect(normalizePortfolioSlug("  Ravi_Studio!!  ")).toBe("ravi-studio");
    expect(normalizePortfolioSlug("a—b•c")).toBe("abc");
  });
  it("collapses repeated hyphens and trims edge hyphens", () => {
    expect(normalizePortfolioSlug("--foo---bar--")).toBe("foo-bar");
    expect(normalizePortfolioSlug("photo   studio")).toBe("photo-studio");
  });
  it("is stable — normalizing a normalized slug is a no-op", () => {
    const s = normalizePortfolioSlug("Some Studio Name");
    expect(normalizePortfolioSlug(s)).toBe(s);
  });
});

describe("portfolio slug — validation", () => {
  it("accepts a clean slug", () => {
    expect(validatePortfolioSlug("anjali-photography")).toEqual({
      ok: true,
      slug: "anjali-photography",
    });
  });
  it("accepts and canonicalizes messy input", () => {
    expect(validatePortfolioSlug("Anjali Photography")).toEqual({
      ok: true,
      slug: "anjali-photography",
    });
  });
  it("rejects too short / too long", () => {
    expect(validatePortfolioSlug("ab").ok).toBe(false);
    expect(validatePortfolioSlug("ab")).toMatchObject({ reason: "too_short" });
    expect(validatePortfolioSlug("a".repeat(PORTFOLIO_SLUG_MAX + 1))).toMatchObject({
      reason: "too_long",
    });
  });
  it("rejects reserved subdomains (case-insensitively)", () => {
    for (const r of ["app", "API", "Admin", "ryzionos", "cdn", "login"]) {
      expect(validatePortfolioSlug(r)).toMatchObject({ ok: false, reason: "reserved" });
    }
    // Single-char reserved names (e.g. "r") are caught by the length rule first — still
    // rejected, just for a different reason.
    expect(validatePortfolioSlug("r").ok).toBe(false);
  });
  it("every reserved word is itself flagged reserved (no gaps)", () => {
    for (const r of RESERVED_PORTFOLIO_SLUGS) {
      // Only meaningful for entries that would otherwise be valid length/shape.
      if (r.length >= 3 && /^[a-z0-9-]+$/.test(r)) {
        expect(validatePortfolioSlug(r).ok).toBe(false);
      }
    }
  });
  it("rejects a slug that normalizes to empty or an edge hyphen", () => {
    expect(validatePortfolioSlug("!!!").ok).toBe(false);
    expect(validatePortfolioSlug("   ").ok).toBe(false);
  });
});

describe("portfolio slug — suggestion", () => {
  it("seeds a candidate from a business name", () => {
    expect(suggestPortfolioSlug("Anjali Photography Studio")).toBe("anjali-photography-studio");
  });
  it("caps at the max length", () => {
    expect(suggestPortfolioSlug("x".repeat(80)).length).toBeLessThanOrEqual(PORTFOLIO_SLUG_MAX);
  });
  it("returns empty when nothing usable is left", () => {
    expect(suggestPortfolioSlug("!!")).toBe("");
    expect(suggestPortfolioSlug(null)).toBe("");
  });
});
