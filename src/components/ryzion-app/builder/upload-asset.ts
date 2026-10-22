import { requestInvitationMediaUpload } from "@/lib/invitation.functions";
import { maybeConvertHeicToJpeg } from "@/lib/heic-to-jpeg";
import { INVITATION_MEDIA_MAX_BYTES, invitationMediaKind } from "@/lib/invitation-media";

/**
 * Upload a photo, video or song picked in the invitation builder and return the permanent URL to
 * store in the document.
 *
 * Files used to be embedded in the document as base64 `data:` URLs. One phone photo pushed the
 * save request past Vercel's 4.5 MB limit and every save after that failed. Now the file goes
 * straight to storage and the document only holds a short link (see lib/invitation-media.ts).
 */

/** Long edge for photos. Sharp on any screen a guest will use, a fraction of a camera original. */
const MAX_EDGE = 2560;
/** Photos at or under this size are uploaded untouched. */
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

const TYPE_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  wav: "audio/wav",
};

/** Some browsers leave `type` empty (or use a legacy alias), so fall back to the extension. */
function contentTypeOf(file: File): string {
  if (file.type && invitationMediaKind(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return TYPE_BY_EXT[ext] ?? file.type;
}

/** Downscale a large photo in the browser. Any failure keeps the original. */
async function shrinkImage(file: File, type: string): Promise<File> {
  if (type === "image/gif" || file.size <= SHRINK_ABOVE_BYTES) return file; // GIFs may be animated
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  // A PNG or WebP may be transparent (a monogram, a floral frame): keep the alpha with WebP.
  // Photos become JPEG. A browser that can't encode WebP hands back PNG, which is still fine.
  const wanted = type === "image/png" || type === "image/webp" ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, wanted, 0.85));
  if (!blob || blob.size >= file.size) return file;
  const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${ext}`, { type: blob.type });
}

export async function uploadBuilderAsset(picked: File): Promise<string> {
  let file = await maybeConvertHeicToJpeg(picked);
  let type = contentTypeOf(file);
  const kind = invitationMediaKind(type);
  if (!kind) {
    if (/\.(heic|heif)$/i.test(file.name)) {
      throw new Error("Couldn't convert this iPhone photo. Export it as JPG and try again.");
    }
    throw new Error("Use a JPG, PNG, WebP or GIF photo, an MP4 video or an MP3 song.");
  }
  if (kind === "image") {
    file = await shrinkImage(file, type);
    type = contentTypeOf(file);
  }

  const max = INVITATION_MEDIA_MAX_BYTES[kind];
  if (file.size > max) {
    throw new Error(`That file is too large. The limit is ${Math.round(max / 1024 / 1024)} MB.`);
  }

  const { uploadUrl, contentType, url } = await requestInvitationMediaUpload({
    data: { contentType: type, size: file.size },
  });
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": contentType },
    body: file,
  });
  if (!res.ok) throw new Error("Upload failed. Please try again.");
  return url;
}
