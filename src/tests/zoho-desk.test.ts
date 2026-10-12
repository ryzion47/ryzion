import { describe, it, expect } from "vitest";
import { buildTicketBody, zohoOAuthHeader, type SupportTicketInput } from "../lib/zoho-desk.server";

const cfg = {
  clientId: "x",
  clientSecret: "y",
  refreshToken: "z",
  orgId: "org123",
  departmentId: "dept456",
};

describe("zohoOAuthHeader", () => {
  it("uses Zoho's own bearer scheme", () => {
    expect(zohoOAuthHeader("tok")).toBe("Zoho-oauthtoken tok");
  });
});

describe("buildTicketBody", () => {
  const base: SupportTicketInput = {
    subject: "Gallery won't upload",
    description: "HEIC files fail at 80%.",
    email: "pat@studio.com",
    name: "Pat Rivera",
    context: { Plan: "STUDIO", UserId: "u-1" },
  };

  it("maps required Desk fields from config + input", () => {
    const body = buildTicketBody(cfg, base);
    expect(body.subject).toBe("Gallery won't upload");
    expect(body.departmentId).toBe("dept456");
    expect(body.channel).toBe("Web");
    expect(body.contact).toEqual({ lastName: "Pat Rivera", email: "pat@studio.com" });
  });

  it("appends context as a readable block under the description", () => {
    const body = buildTicketBody(cfg, base);
    expect(body.description).toContain("HEIC files fail at 80%.");
    expect(body.description).toContain("Plan: STUDIO");
    expect(body.description).toContain("UserId: u-1");
  });

  it("falls back to the email local-part when no name is given", () => {
    const body = buildTicketBody(cfg, { ...base, name: undefined });
    expect(body.contact.lastName).toBe("pat");
  });

  it("leaves the description untouched when there is no context", () => {
    const body = buildTicketBody(cfg, { ...base, context: undefined });
    expect(body.description).toBe("HEIC files fail at 80%.");
  });
});
