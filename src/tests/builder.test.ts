/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, beforeEach } from "vitest";

// Mock TanStack Start server function builder
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: vi.fn().mockImplementation(() => {
      let validator: any = null;
      const builder = {
        middleware: vi.fn().mockImplementation(() => builder),
        inputValidator: vi.fn().mockImplementation((val) => {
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
              context: {
                userId: "test-user-id",
                supabase: {
                  from: vi.fn().mockImplementation(() => ({
                    insert: vi.fn().mockResolvedValue({ error: null }),
                  })),
                },
              },
            });
          };
          return fn;
        }),
      };
      return builder;
    }),
  };
});

// Mock rate limiter
const mockEnforce = vi.fn();
const mockLogSecurityEvent = vi.fn();
vi.mock("../lib/rate-limit.server", () => ({
  enforce: mockEnforce,
  logSecurityEvent: mockLogSecurityEvent,
}));

// Mock AI SDK and Provider
vi.mock("ai", () => ({
  generateText: vi.fn().mockResolvedValue({
    output: {
      headline: "Mock Headline",
      subheadline: "Mock Subheadline",
      cta: "Mock CTA",
      story: "Mock Story",
      seo_title: "Mock SEO Title",
      seo_description: "Mock SEO Description",
    },
  }),
  Output: {
    object: vi.fn(),
  },
}));

vi.mock("./ai-gateway.server", () => ({
  createAiProvider: vi.fn().mockReturnValue(() => "mock-model"),
}));

import { generateAiCopy } from "../lib/builder.functions";

describe("Builder AI Copy Generation Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OPENROUTER_API_KEY = "test-api-key";
  });

  test("generateAiCopy runs successfully when rate limits allow", async () => {
    mockEnforce.mockResolvedValue({ allowed: true, remaining: 10, retryAfter: 0 });

    const result = await generateAiCopy({
      data: { prompt: "A beautiful wedding in Goa", tone: "romantic" },
    });

    expect(result).toBeDefined();
    expect(result.headline).toBe("Mock Headline");
    expect(mockEnforce).toHaveBeenCalledTimes(2); // "ai" and "ai_daily"
  });

  test("generateAiCopy throws 429 when rate limited", async () => {
    mockEnforce.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfter: 30 });

    let thrown: any = null;
    try {
      await generateAiCopy({
        data: { prompt: "A beautiful wedding in Goa", tone: "romantic" },
      });
    } catch (e) {
      thrown = e;
    }

    expect(thrown).toBeInstanceOf(Response);
    expect(thrown.status).toBe(429);
    const text = await thrown.text();
    expect(text).toContain("AI rate limit reached");
    expect(mockLogSecurityEvent).toHaveBeenCalledTimes(1);
  });
});
