import { describe, it, expect } from "vitest";
import {
  LOGO_FOLDER,
  ALLOWED_LOGO_MIME,
  MAX_LOGO_BYTES,
  logoPathPrefix,
  toLogoUrl,
} from "../lib/branding.functions";

const ORG = "b78670f8-ee61-40d1-898b-2cdc038811b8";
const OTHER = "5b0c6242-f7b5-4336-9c4a-55c08b87642f";

describe("studio logo storage", () => {
  it("keeps logos under the organization's own tenant prefix", () => {
    const prefix = logoPathPrefix(ORG);
    // Same tenant/<org>/ root as gallery photos, so anything that derives the owning tenant
    // from an object key — usage rollups, audit, lifecycle rules — keeps working.
    expect(prefix).toBe(`tenant/${ORG}/${LOGO_FOLDER}/`);
    expect(prefix.startsWith(`tenant/${ORG}/`)).toBe(true);
  });

  it("gives each organization a distinct prefix", () => {
    expect(logoPathPrefix(ORG)).not.toBe(logoPathPrefix(OTHER));
    expect(logoPathPrefix(ORG).startsWith(logoPathPrefix(OTHER))).toBe(false);
  });

  it("passes a legacy Supabase URL straight through", async () => {
    // Logos uploaded before the move to B2 are public URLs already. They must keep rendering
    // without a backfill, so they are returned unchanged rather than signed as a key.
    const legacy =
      "https://bdjulmenjmdsngmqnwnn.supabase.co/storage/v1/object/public/ryzion-media/org-logos/x/logo-1.jpg";
    expect(await toLogoUrl(legacy)).toBe(legacy);
  });

  it("returns null for no logo", async () => {
    expect(await toLogoUrl(null)).toBe(null);
    expect(await toLogoUrl("")).toBe(null);
  });

  it("rejects SVG, which can carry script into a client portal", () => {
    expect((ALLOWED_LOGO_MIME as readonly string[]).includes("image/svg+xml")).toBe(false);
    expect(ALLOWED_LOGO_MIME).toContain("image/png");
    expect(ALLOWED_LOGO_MIME).toContain("image/jpeg");
  });

  it("caps a logo well below the gallery's limits", () => {
    expect(MAX_LOGO_BYTES).toBe(2 * 1024 * 1024);
  });
});
