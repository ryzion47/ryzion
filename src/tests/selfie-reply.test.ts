import { describe, expect, it } from "vitest";
import { endpointTail, interpretSelfieReply } from "@/lib/storage/selfie-reply";

describe("interpretSelfieReply", () => {
  it("returns the embedding of a good reply", () => {
    const r = interpretSelfieReply(200, { success: true, embedding: [0.1, 0.2] });
    expect(r).toEqual({ ok: true, embedding: [0.1, 0.2] });
  });

  it("asks for a new selfie only when the worker found no face", () => {
    const r = interpretSelfieReply(200, {
      success: false,
      error: "NO_FACE_DETECTED",
      message: "No face found in image.",
    });
    expect(r.ok === false && r.kind).toBe("no_face");
  });

  it("flags the index endpoint answering a selfie as a setup problem, not lighting", () => {
    // What production got with MODAL_AI_SELFIE_URL set to the index_batch URL.
    const r = interpretSelfieReply(200, { success: true, photos_processed: 0, faces: [] });
    expect(r.ok === false && r.kind).toBe("misconfigured");
    expect(r.ok === false && r.message).not.toMatch(/lighting/);
  });

  it("separates an outage from a worker that failed on the image", () => {
    expect(interpretSelfieReply(502, null)).toMatchObject({ ok: false, kind: "unavailable" });
    expect(
      interpretSelfieReply(200, { success: false, error: "cannot identify image file" }),
    ).toMatchObject({
      ok: false,
      kind: "worker_error",
    });
  });
});

describe("endpointTail", () => {
  it("keeps only the end of the worker host", () => {
    expect(
      endpointTail("https://acme--ryzion-face-worker-faceanalysisworker-extract-selfie.modal.run"),
    ).toBe("extract-selfie.modal.run");
    expect(endpointTail("not a url")).toBe("invalid-url");
  });
});
