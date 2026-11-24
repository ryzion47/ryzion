import { describe, it, test, expect, afterEach, vi } from "vitest";
import {
  isPhotographyStudioClient,
  detectDomainContext,
  getBaseDomain,
  getDomainUrl,
  isRedirectAllowed,
  shouldUseSubdomains,
} from "../lib/domain";
import { getRootDomain } from "../lib/env";

afterEach(() => vi.unstubAllEnvs());

/**
 * The refactor's central claim is that an environment with no VITE_BASE_DOMAIN behaves
 * exactly as it did before the variable existed. These cases are the pre-migration
 * behaviour, written down so a later cleanup cannot quietly change it.
 */
describe("unconfigured — pre-migration behaviour is preserved", () => {
  it("resolves the environment ladder from the host", () => {
    expect(getBaseDomain("login.dev.ryzionos.com")).toBe("dev.ryzionos.com");
    expect(getBaseDomain("app.testing.ryzionos.com")).toBe("testing.ryzionos.com");
    expect(getBaseDomain("app.ryzionos.com")).toBe("ryzionos.com");
    expect(getBaseDomain("ryzionos.com")).toBe("ryzionos.com");
  });

  it("keeps localhost and vercel.app special", () => {
    expect(getBaseDomain("localhost")).toBe("localhost");
    expect(getBaseDomain("app.localhost")).toBe("localhost");
    expect(getBaseDomain("ryzion-abc123.vercel.app")).toBe("ryzion-abc123.vercel.app");
  });

  it("still falls back for an unknown host, but says so", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(getBaseDomain("something-else.example.com")).toBe("ryzionos.com");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("enables subdomains only where it used to", () => {
    expect(shouldUseSubdomains("ryzionos.com")).toBe(true);
    expect(shouldUseSubdomains("login.dev.ryzionos.com")).toBe(true);
    // Three-label apexes are single-host: this is why testing.ryzionos.com is path-routed.
    expect(shouldUseSubdomains("dev.ryzionos.com")).toBe(false);
    expect(shouldUseSubdomains("testing.ryzionos.com")).toBe(false);
    expect(shouldUseSubdomains("localhost")).toBe(false);
    expect(shouldUseSubdomains("x.vercel.app")).toBe(false);
  });

  it("builds the same URLs as before", () => {
    expect(getDomainUrl("marketing", "ryzionos.com")).toBe("https://ryzionos.com");
    expect(getDomainUrl("app", "ryzionos.com")).toBe("https://app.ryzionos.com");
    expect(getDomainUrl("login", "app.dev.ryzionos.com")).toBe("https://login.dev.ryzionos.com");
    // Subdomains off — every context collapses onto the one host.
    expect(getDomainUrl("login", "testing.ryzionos.com")).toBe("https://testing.ryzionos.com");
  });
});

describe("configured — VITE_BASE_DOMAIN drives every generated link", () => {
  it("takes the configured domain as authoritative", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "ryzionos.com");
    expect(getBaseDomain("app.ryzionos.com")).toBe("ryzionos.com");
    expect(getDomainUrl("login", "app.ryzionos.com")).toBe("https://login.ryzionos.com");
    expect(getDomainUrl("marketing", "app.ryzionos.com")).toBe("https://ryzionos.com");
  });

  it("honours VITE_ENABLE_SUBDOMAINS on the client, which it previously did not", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "dev.ryzionos.com");
    vi.stubEnv("VITE_ENABLE_SUBDOMAINS", "false");
    expect(shouldUseSubdomains("dev.ryzionos.com")).toBe(false);
    // This is §3 option (c): one host, contexts on paths.
    expect(getDomainUrl("login", "dev.ryzionos.com")).toBe("https://dev.ryzionos.com");
    expect(getDomainUrl("app", "dev.ryzionos.com")).toBe("https://dev.ryzionos.com");
  });

  it("can force subdomains on where the host shape would not imply them", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "dev.ryzionos.com");
    vi.stubEnv("VITE_ENABLE_SUBDOMAINS", "true");
    expect(shouldUseSubdomains("dev.ryzionos.com")).toBe(true);
    expect(getDomainUrl("login", "dev.ryzionos.com")).toBe("https://login.dev.ryzionos.com");
  });

  it("leaves localhost alone regardless of configuration", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "ryzionos.com");
    expect(getBaseDomain("app.localhost")).toBe("localhost");
    expect(shouldUseSubdomains("localhost")).toBe(false);
  });
});

/** Context detection keys off subdomain prefixes and must survive the rename untouched. */
describe("detectDomainContext is domain-independent", () => {
  it("reads the prefix, not the domain", () => {
    for (const domain of ["ryzionos.com", "ryzionos.com", "dev.ryzionos.com", "localhost"]) {
      expect(detectDomainContext(`login.${domain}`)).toBe("login");
      expect(detectDomainContext(`app.${domain}`)).toBe("app");
      expect(detectDomainContext(`invitation.${domain}`)).toBe("invitation");
      expect(detectDomainContext(domain)).toBe("marketing");
    }
  });

  it("does not match an environment-prefixed host — why §3 option (a) was rejected", () => {
    expect(detectDomainContext("dev-login.ryzionos.com")).toBe("marketing");
    expect(detectDomainContext("dev-app.ryzionos.com")).toBe("marketing");
  });
});

describe("isRedirectAllowed", () => {
  it("allows relative paths, and absolute URLs on the live domain when unconfigured", () => {
    // Unconfigured, the allowlist falls back to getRootDomain() rather than to an empty
    // set. Empty would reject every absolute redirect silently and drop the user on the
    // default route after login, which reads as a routing bug rather than missing config.
    expect(isRedirectAllowed("/app/projects")).toBe(true);
    expect(isRedirectAllowed("https://app.ryzionos.com/app")).toBe(true);
    expect(isRedirectAllowed("https://ryzionos.com/")).toBe(true);
  });

  it("allows the configured domain", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "ryzionos.com");
    expect(isRedirectAllowed("https://app.ryzionos.com/app")).toBe(true);
    expect(isRedirectAllowed("https://ryzionos.com/i/some-slug")).toBe(true);
  });

  it("no longer accepts the retired domain", () => {
    // LEGACY_BASE_DOMAINS was emptied when ryzion.site was retired. Every host on it
    // answers 308 to its ryzionos.com counterpart, so a redirectTo aimed there would
    // bounce the user through a dead hop — and keeping it whitelisted only widened the
    // open-redirect surface this function exists to narrow.
    vi.stubEnv("VITE_BASE_DOMAIN", "ryzionos.com");
    expect(isRedirectAllowed("https://ryzion.site/")).toBe(false);
    expect(isRedirectAllowed("https://app.ryzion.site/app")).toBe(false);
  });

  it("rejects a lookalike domain that the old suffix check accepted", () => {
    // "evil-ryzionos.com".endsWith("ryzionos.com") is true — the previous implementation
    // treated this attacker-registrable domain as first-party.
    expect(isRedirectAllowed("https://evil-ryzionos.com/steal")).toBe(false);
    expect(isRedirectAllowed("https://notryzionos.com/")).toBe(false);
  });

  it("rejects unrelated hosts and junk", () => {
    expect(isRedirectAllowed("https://example.com/")).toBe(false);
    expect(isRedirectAllowed("not a url")).toBe(false);
    expect(isRedirectAllowed("")).toBe(false);
  });
});

describe("getRootDomain", () => {
  it("strips the environment prefix so company addresses land on the apex", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "dev.ryzionos.com");
    expect(getRootDomain()).toBe("ryzionos.com");
    vi.stubEnv("VITE_BASE_DOMAIN", "test.ryzionos.com");
    expect(getRootDomain()).toBe("ryzionos.com");
  });

  it("leaves an apex alone", () => {
    vi.stubEnv("VITE_BASE_DOMAIN", "ryzionos.com");
    expect(getRootDomain()).toBe("ryzionos.com");
  });

  it("falls back to the current domain when unconfigured, not the retired one", () => {
    // A missing VITE_BASE_DOMAIN used to yield ryzionos.com, which put
    // sales@ryzionos.com in the footer and on the trial paywall. That domain now
    // only 301s to ryzionos.com and a redirect does not forward email.
    expect(getRootDomain()).toBe("ryzionos.com");
  });
});

import { portfolioTargetFromHost } from "@/lib/domain";

describe("portfolioTargetFromHost", () => {
  it("maps a studio subdomain to a slug on every env base", () => {
    expect(portfolioTargetFromHost("anjali.ryzionos.com")).toEqual({
      kind: "subdomain",
      slug: "anjali",
    });
    expect(portfolioTargetFromHost("anjali.dev.ryzionos.com")).toEqual({
      kind: "subdomain",
      slug: "anjali",
    });
    expect(portfolioTargetFromHost("Anjali.ryzionos.com:443")).toEqual({
      kind: "subdomain",
      slug: "anjali",
    });
    expect(portfolioTargetFromHost("anjali-photo.localhost")).toEqual({
      kind: "subdomain",
      slug: "anjali-photo",
    });
  });

  it("never treats a system subdomain or bare env host as a portfolio", () => {
    for (const h of [
      "ryzionos.com",
      "dev.ryzionos.com",
      "app.ryzionos.com",
      "api.ryzionos.com",
      "www.ryzionos.com",
      "cdn-dev.ryzionos.com",
      "localhost",
      "branch-x.vercel.app",
    ]) {
      expect(portfolioTargetFromHost(h)).toBeNull();
    }
  });

  it("treats any other real domain as a custom domain", () => {
    expect(portfolioTargetFromHost("studio.com")).toEqual({ kind: "custom", domain: "studio.com" });
    expect(portfolioTargetFromHost("www.myphotos.co.uk")).toEqual({
      kind: "custom",
      domain: "www.myphotos.co.uk",
    });
  });
});

describe("isPhotographyStudioClient (post-login routing)", () => {
  test("a studio's converted client goes to the photo portal", () => {
    expect(
      isPhotographyStudioClient({
        isClientRole: true,
        businessType: "photography",
        companyType: "studio",
      }),
    ).toBe(true);
    expect(
      isPhotographyStudioClient({
        isClientRole: true,
        businessType: "Photography",
        companyType: null,
      }),
    ).toBe(true);
  });

  test("a self-serve invitation customer does not (their own workspace defaults to photography)", () => {
    expect(
      isPhotographyStudioClient({
        isClientRole: true,
        businessType: "photography",
        companyType: "invitation",
      }),
    ).toBe(false);
  });

  test("other verticals and non-clients keep the invitation product", () => {
    expect(
      isPhotographyStudioClient({
        isClientRole: true,
        businessType: "planner",
        companyType: "studio",
      }),
    ).toBe(false);
    expect(
      isPhotographyStudioClient({
        isClientRole: false,
        businessType: "photography",
        companyType: "studio",
      }),
    ).toBe(false);
  });
});
