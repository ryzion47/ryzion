/* eslint-disable @typescript-eslint/no-explicit-any */
// Regression: QA-001 — registerUploadedAsset accepted a caller-supplied object
// key with no tenant check, so any authenticated user could register a row
// pointing at another tenant's object and then obtain a signed URL for it via
// signAssetUrl (which signs asset.path with service credentials).
// It also skipped the existence check finalizeUpload performs, so a failed
// browser-side PUT left a permanent row rendering as a broken gallery tile.
// Found by /qa on 2026-08-06
// Report: .gstack/qa-reports/qa-report-localhost-2026-08-06.md
import { describe, test, expect, vi, beforeEach } from "vitest";

const OWN_ORG = "7d8fca00-0ba8-4966-a5aa-825f6f7c6ba7";
const OTHER_ORG = "4acc6b9b-a4fd-4495-aac8-bf081354dca4";

// Mock TanStack Start server function builder, supplying the RLS-scoped
// `supabase` client the real middleware would put on context.
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    createServerFn: vi.fn().mockImplementation(() => {
      let validator: any = null;
      const builder: any = {
        middleware: vi.fn().mockImplementation(() => builder),
        validator: vi.fn().mockImplementation((val: any) => {
          validator = val;
          return builder;
        }),
        handler: vi.fn().mockImplementation((handlerFn: any) => {
          return async (args: any) => {
            const payload = args && typeof args === "object" && "data" in args ? args.data : args;
            const parsed = validator ? validator(payload) : payload;
            return handlerFn({
              data: parsed,
              context: { userId: "mock-user-id", supabase: mockSupabase },
            });
          };
        }),
      };
      return builder;
    }),
  };
});

// The org the profiles lookup reports for the caller. Mutable so the
// no-organization path can be exercised; reset to OWN_ORG before each test.
let callerOrg: string | null = OWN_ORG;

// RLS-scoped client: profiles lookup returns the caller's org; inserts succeed.
const mockSupabase: any = {
  from: vi.fn().mockImplementation((table: string) => {
    const qb: any = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi
        .fn()
        .mockImplementation(async () =>
          table === "profiles"
            ? { data: { current_organization_id: callerOrg }, error: null }
            : { data: null, error: null },
        ),
      insert: vi.fn().mockImplementation(() => qb),
      single: vi.fn().mockResolvedValue({ data: { id: "new-asset-id" }, error: null }),
    };
    return qb;
  }),
};

// Storage provider: the object exists only under OWN_ORG.
vi.mock("../storage/storage.service", () => ({
  getStorageProvider: async () => ({
    id: "b2",
    bucket: "test-bucket",
    head: async (key: string) =>
      key.includes("exists.jpg")
        ? { size: 123, contentType: "image/jpeg", etag: "etag-exists" }
        : null,
    signGet: async () => ({
      url: "https://example/signed",
      method: "GET",
      ttlSeconds: 900,
      expiresAt: "",
    }),
    signPut: async () => ({
      url: "https://example/signed",
      method: "PUT",
      ttlSeconds: 900,
      expiresAt: "",
    }),
    delete: async () => {},
  }),
}));

const { registerUploadedAsset } = await import("../lib/gallery.functions");

describe("registerUploadedAsset tenant scoping", () => {
  beforeEach(() => {
    callerOrg = OWN_ORG;
  });

  test("rejects an object key belonging to another organization", async () => {
    await expect(
      registerUploadedAsset({
        data: {
          path: `tenant/${OTHER_ORG}/gallery/album/abc/exists.jpg`,
          original_name: "stolen.jpg",
          bytes: 1,
        },
      } as any),
    ).rejects.toThrow(/does not belong to your organization/i);
  });

  test("rejects an own-tenant key whose object never landed in storage", async () => {
    await expect(
      registerUploadedAsset({
        data: {
          path: `tenant/${OWN_ORG}/gallery/album/abc/missing.jpg`,
          original_name: "ghost.jpg",
          bytes: 1,
        },
      } as any),
    ).rejects.toThrow(/did not finish uploading/i);
  });

  test("rejects a key that traverses out of the caller's tenant prefix", async () => {
    // Passes a naive startsWith() check: the string does begin with the caller's
    // prefix, but the `..` walks back out to another tenant.
    await expect(
      registerUploadedAsset({
        data: {
          path: `tenant/${OWN_ORG}/../${OTHER_ORG}/gallery/album/abc/exists.jpg`,
          original_name: "traversal.jpg",
          bytes: 1,
        },
      } as any),
    ).rejects.toThrow(/invalid path segment/i);
  });

  test("rejects an empty path segment", async () => {
    await expect(
      registerUploadedAsset({
        data: {
          path: `tenant/${OWN_ORG}//gallery/album/abc/exists.jpg`,
          original_name: "double-slash.jpg",
          bytes: 1,
        },
      } as any),
    ).rejects.toThrow(/invalid path segment/i);
  });

  test("rejects a caller with no active organization", async () => {
    callerOrg = null;
    await expect(
      registerUploadedAsset({
        data: {
          path: `tenant/${OWN_ORG}/gallery/album/abc/exists.jpg`,
          original_name: "no-org.jpg",
          bytes: 1,
        },
      } as any),
    ).rejects.toThrow(/no active organization/i);
  });

  test("accepts an own-tenant key whose object exists", async () => {
    const row = await registerUploadedAsset({
      data: {
        path: `tenant/${OWN_ORG}/gallery/album/abc/exists.jpg`,
        original_name: "ok.jpg",
        bytes: 1,
      },
    } as any);
    expect(row).toEqual({ id: "new-asset-id" });
  });

  // A registered photo is a finished upload, so it records the object's etag the way
  // finalizeUpload does. With etag null it looked like a ghost upload (and couldn't be a cover).
  test("records the object's etag from the storage HEAD", async () => {
    mockSupabase.from.mockClear();
    await registerUploadedAsset({
      data: {
        path: `tenant/${OWN_ORG}/gallery/album/abc/exists.jpg`,
        original_name: "ok.jpg",
        bytes: 1,
      },
    } as any);
    const assetQb = mockSupabase.from.mock.results.find(
      (_r: any, i: number) => mockSupabase.from.mock.calls[i][0] === "storage_assets",
    )?.value;
    expect(assetQb.insert).toHaveBeenCalledWith(
      expect.objectContaining({ etag: "etag-exists", bytes: 123 }),
    );
  });
});
