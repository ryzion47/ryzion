/** Reading the Modal selfie worker's reply (extract_selfie). */

export type SelfieReply =
  | { ok: true; embedding: number[] }
  | {
      ok: false;
      kind: "no_face" | "misconfigured" | "unavailable" | "worker_error";
      error: string;
      message: string;
    };

/**
 * Read the selfie worker's reply. Only a genuine "no face" answer may tell the guest to retake
 * the photo: every failure used to fall back to "No clear face was detected… good lighting",
 * which in production hid a MODAL_AI_SELFIE_URL pointing at the index endpoint (that one answers
 * `{ success: true, faces: [] }` with no embedding).
 */
export function interpretSelfieReply(status: number, body: unknown): SelfieReply {
  const r = (body ?? {}) as { success?: unknown; embedding?: unknown; error?: unknown };
  const okStatus = status >= 200 && status < 300;
  if (okStatus && r.success === true && Array.isArray(r.embedding) && r.embedding.length > 0) {
    return { ok: true, embedding: r.embedding as number[] };
  }
  if (r.error === "NO_FACE_DETECTED") {
    return {
      ok: false,
      kind: "no_face",
      error: "NO_FACE_DETECTED",
      message:
        "No clear face was detected in your selfie. Please try again facing the camera in good light.",
    };
  }
  if (r.success === true) {
    return {
      ok: false,
      kind: "misconfigured",
      error: "SELFIE_ENDPOINT_MISCONFIGURED",
      message: "AI Face Scan isn't set up correctly on this site yet. Please let the studio know.",
    };
  }
  if (!okStatus && r.error === undefined) {
    return {
      ok: false,
      kind: "unavailable",
      error: `HTTP_${status}`,
      message: "AI Face Scan is momentarily unavailable. Please retry in a few seconds.",
    };
  }
  return {
    ok: false,
    kind: "worker_error",
    error: String(r.error ?? "SELFIE_FAILED"),
    message: "We couldn't read that selfie. Please try again or use a different photo.",
  };
}

/** The tail of a worker URL's host (e.g. "extract-selfie.modal.run"), safe to log. */
export function endpointTail(url: string): string {
  try {
    return new URL(url).hostname.split("-").slice(-2).join("-");
  } catch {
    return "invalid-url";
  }
}
