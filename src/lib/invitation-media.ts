/**
 * Media uploaded from the invitation builder (photos, background videos, music).
 *
 * These files used to be read into base64 `data:` URLs and saved inside the builder document. One
 * phone photo made the document several MB, and once it passed Vercel's 4.5 MB request limit every
 * later save failed with 413. They now go straight to Backblaze and the document stores a short,
 * permanent link to this app: `/api/public/invitation-media/<key>`. That route redirects to a freshly
 * signed CDN URL, so the link never expires even though the bucket is private and signed URLs do.
 *
 * Shared by the browser uploader, the server fn that signs the upload, and the redirect route.
 */

/** Every key lives under this prefix; the public redirect route serves nothing else. */
export const INVITATION_MEDIA_PREFIX = "invitations/";

/** Path of the public redirect route. The document stores `${route}${key}`. */
export const INVITATION_MEDIA_ROUTE = "/api/public/invitation-media/";

const IMAGE = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
} as const;
const VIDEO = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as const;
const AUDIO = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
} as const;

/** File extension for each accepted MIME type. SVG is excluded on purpose: it can carry script. */
export const INVITATION_MEDIA_TYPES: Record<string, string> = { ...IMAGE, ...VIDEO, ...AUDIO };

export type InvitationMediaKind = "image" | "video" | "audio";

export function invitationMediaKind(contentType: string): InvitationMediaKind | null {
  if (contentType in IMAGE) return "image";
  if (contentType in VIDEO) return "video";
  if (contentType in AUDIO) return "audio";
  return null;
}

/** Upper bound per kind, after the browser has shrunk large photos. */
export const INVITATION_MEDIA_MAX_BYTES: Record<InvitationMediaKind, number> = {
  image: 10 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  audio: 20 * 1024 * 1024,
};

const KEY_RE =
  /^invitations\/[0-9a-f-]{36}\/\d{10,16}-[a-z0-9]{6,32}\.(jpg|png|webp|avif|gif|mp4|webm|mov|mp3|m4a|aac|ogg|wav)$/;

/** True only for keys this feature creates. The redirect route signs nothing else. */
export function isInvitationMediaKey(key: string): boolean {
  return KEY_RE.test(key);
}

export function invitationMediaUrl(key: string): string {
  return `${INVITATION_MEDIA_ROUTE}${key}`;
}
