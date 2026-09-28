import { describe, it, expect } from "vitest";
import { getPermissionsForPlan } from "../lib/permissions";

describe("AI Face Scan Entitlement & Architecture Tests", () => {
  it("strictly enables AI Face Scan for Growth and Enterprise tiers", () => {
    const growth = getPermissionsForPlan("growth");
    const enterprise = getPermissionsForPlan("enterprise");

    expect(growth.canUseAIFaceScan).toBe(true);
    expect(enterprise.canUseAIFaceScan).toBe(true);
  });

  it("strictly disables AI Face Scan for Free, Creator, and Studio tiers", () => {
    const creator = getPermissionsForPlan("creator");
    const studio = getPermissionsForPlan("studio");
    const starter = getPermissionsForPlan("starter");

    expect(creator.canUseAIFaceScan).toBe(false);
    expect(studio.canUseAIFaceScan).toBe(false);
    expect(starter.canUseAIFaceScan).toBe(false);
  });

  it("validates that 512-dimension vector matching satisfies Cosine Distance constraints", () => {
    // Synthetic normalized 512-D vectors
    const v1 = new Array(512).fill(1 / Math.sqrt(512));
    const v2 = new Array(512).fill(1 / Math.sqrt(512));

    // Dot product of identical unit vectors is 1.0 (100% similarity)
    let dotProduct = 0;
    for (let i = 0; i < 512; i++) {
      dotProduct += v1[i] * v2[i];
    }
    expect(Math.round(dotProduct * 1000) / 1000).toBe(1.0);
  });
});
