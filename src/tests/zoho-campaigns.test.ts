import { describe, it, expect } from "vitest";
import { buildContactInfo, splitName, zohoOAuthHeader } from "../lib/zoho-campaigns.server";

describe("zohoOAuthHeader", () => {
  it("uses Zoho's own bearer scheme", () => {
    expect(zohoOAuthHeader("abc.123")).toBe("Zoho-oauthtoken abc.123");
  });
});

describe("splitName", () => {
  it("handles a single name", () => {
    expect(splitName("Pat")).toEqual({ first: "Pat" });
  });
  it("splits first and last", () => {
    expect(splitName("Pat Rivera")).toEqual({ first: "Pat", last: "Rivera" });
  });
  it("keeps middle names with the first", () => {
    expect(splitName("Pat A. Rivera")).toEqual({ first: "Pat A.", last: "Rivera" });
  });
  it("returns empty for blank input", () => {
    expect(splitName("  ")).toEqual({});
    expect(splitName(undefined)).toEqual({});
  });
});

describe("buildContactInfo", () => {
  it("maps the email onto the exact 'Contact Email' field", () => {
    expect(JSON.parse(buildContactInfo("a@b.com"))).toEqual({ "Contact Email": "a@b.com" });
  });

  it("includes split name fields when a name is given", () => {
    expect(JSON.parse(buildContactInfo("a@b.com", "Pat Rivera"))).toEqual({
      "Contact Email": "a@b.com",
      "First Name": "Pat",
      "Last Name": "Rivera",
    });
  });

  it("survives URL-encoding for the contactinfo query param", () => {
    const raw = buildContactInfo("a+tag@b.com", "Pat Rivera");
    const back = JSON.parse(decodeURIComponent(encodeURIComponent(raw)));
    expect(back["Contact Email"]).toBe("a+tag@b.com");
  });
});
