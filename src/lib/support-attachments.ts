/**
 * Shared constraints for support-ticket attachments, used by BOTH the client form (to validate
 * before upload and show friendly errors) and the server fn (to re-validate — never trust the
 * client). Keep this file free of server-only imports so the browser bundle can use it.
 */

export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file

/** Screenshots are the main case; PDFs cover logs/invoices. Kept deliberately tight. */
export const ACCEPTED_ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "application/pdf",
] as const;

/** For the <input accept="…"> attribute. */
export const ACCEPT_ATTR = [...ACCEPTED_ATTACHMENT_TYPES, ".heic"].join(",");

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Returns an error string if this file is not allowed, or null if it's fine. */
export function validateAttachment(file: {
  type: string;
  size: number;
  name: string;
}): string | null {
  const typeOk =
    (ACCEPTED_ATTACHMENT_TYPES as readonly string[]).includes(file.type) ||
    /\.(png|jpe?g|gif|webp|heic|pdf)$/i.test(file.name);
  if (!typeOk) return `${file.name}: unsupported type (use an image or PDF)`;
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `${file.name}: too large (${formatBytes(file.size)}, max ${formatBytes(MAX_ATTACHMENT_BYTES)})`;
  }
  if (file.size === 0) return `${file.name}: file is empty`;
  return null;
}
