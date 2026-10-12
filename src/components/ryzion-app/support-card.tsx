import { useRef, useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { LifeBuoy, Paperclip, X, CheckCircle2, FileText, UploadCloud } from "lucide-react";
import { createSupportTicket } from "@/lib/support.functions";
import {
  ACCEPT_ATTR,
  MAX_ATTACHMENTS,
  formatBytes,
  validateAttachment,
} from "@/lib/support-attachments";

type Picked = { id: string; file: File; preview?: string };

/**
 * In-app support form (Settings → Help & support). Submits to Zoho Desk via createSupportTicket,
 * with optional screenshot/file attachments (drag or click). On success it shows an inline panel
 * with the ticket number; any failure surfaces an "email us" fallback so a customer is never stuck.
 * Reachable even on an expired trial (the server fn uses requireSupabaseAuthAllowExpired).
 */
export function SupportCard() {
  const submit = useServerFn(createSupportTicket);
  const fileInput = useRef<HTMLInputElement>(null);

  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<Picked[]>([]);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending">("idle");
  const [done, setDone] = useState<{ ticketNumber?: string; attachmentsFailed?: number } | null>(
    null,
  );

  // Revoke any object URLs we created for image previews when files change / on unmount.
  useEffect(() => {
    return () => files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canSend = subject.trim().length >= 3 && message.trim().length >= 10 && status === "idle";

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const accepted: Picked[] = [];
    for (const file of incoming) {
      if (files.length + accepted.length >= MAX_ATTACHMENTS) {
        toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
        break;
      }
      const err = validateAttachment({ type: file.type, size: file.size, name: file.name });
      if (err) {
        toast.error(err);
        continue;
      }
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
      accepted.push({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        preview,
      });
    }
    if (accepted.length) setFiles((prev) => [...prev, ...accepted]);
  }

  function removeFile(id: string) {
    setFiles((prev) => {
      const gone = prev.find((f) => f.id === id);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return prev.filter((f) => f.id !== id);
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setStatus("sending");
    try {
      const fd = new FormData();
      fd.set("subject", subject.trim());
      fd.set("message", message.trim());
      files.forEach((f) => fd.append("files", f.file, f.file.name));

      const res = await submit({ data: fd });
      if (res.ok) {
        setDone({ ticketNumber: res.ticketNumber, attachmentsFailed: res.attachmentsFailed });
        // Clear the form + previews.
        files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
        setFiles([]);
        setSubject("");
        setMessage("");
        if (res.attachmentsFailed && res.attachmentsFailed > 0) {
          toast.warning(
            `Ticket created, but ${res.attachmentsFailed} attachment(s) didn't upload. You can reply to the email with them.`,
          );
        }
      } else {
        toast.error(res.message || "Couldn't send. Please email hello@ryzionos.com.");
      }
    } catch {
      toast.error("Something went wrong. Please email hello@ryzionos.com.");
    } finally {
      setStatus("idle");
    }
  }

  const cardCls =
    "rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl";

  if (done) {
    return (
      <div className={cardCls}>
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <CheckCircle2 className="h-10 w-10 text-emerald-400" />
          <h2 className="text-base font-medium">Thanks — your request is in.</h2>
          <p className="max-w-sm text-[13px] leading-relaxed text-white/55">
            {done.ticketNumber ? (
              <>
                We opened ticket{" "}
                <span className="font-medium text-white/80">#{done.ticketNumber}</span> and emailed
                you a confirmation. We usually reply within one business day.
              </>
            ) : (
              <>
                We've logged your request and will reply by email, usually within one business day.
              </>
            )}
          </p>
          <button
            onClick={() => setDone(null)}
            className="mt-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white/80 transition hover:bg-white/[0.07]"
          >
            Send another request
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={cardCls}>
      <div className="mb-4 flex items-center gap-2">
        <LifeBuoy className="h-4 w-4 text-[#a8bcff]" />
        <h2 className="text-sm font-medium">Help &amp; support</h2>
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-white/50">
        Tell us what you need and we'll open a support ticket. Attach a screenshot and we'll sort it
        faster. We reply by email, usually within one business day — or write to{" "}
        <a href="mailto:hello@ryzionos.com" className="text-[#a8bcff] hover:underline">
          hello@ryzionos.com
        </a>
        .
      </p>

      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-[11px] text-white/40">Subject</label>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={200}
            placeholder="Briefly, what's this about?"
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm outline-none placeholder:text-white/25 focus:border-[var(--op-brand)]/50"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-white/40">Message</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={5000}
            rows={5}
            placeholder="Describe the issue or question. Include steps, links, or what you expected."
            className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm outline-none placeholder:text-white/25 focus:border-[var(--op-brand)]/50"
          />
        </div>

        {/* Attachments */}
        <div>
          <label className="mb-1 block text-[11px] text-white/40">
            Attachments{" "}
            <span className="text-white/25">· up to {MAX_ATTACHMENTS}, images or PDF</span>
          </label>

          <div
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-3 py-5 text-center transition ${
              dragging
                ? "border-[var(--op-brand)]/60 bg-[var(--op-brand)]/8"
                : "border-white/15 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.03]"
            }`}
          >
            <UploadCloud className="h-5 w-5 text-white/40" />
            <span className="text-[12px] text-white/50">
              <span className="text-[#a8bcff]">Click to upload</span> or drag &amp; drop
            </span>
            <span className="text-[10px] text-white/30">
              PNG, JPG, GIF, WebP, HEIC or PDF · max 10 MB each
            </span>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT_ATTR}
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = ""; // allow re-picking the same file
            }}
          />

          {files.length > 0 && (
            <ul className="mt-2 space-y-2">
              {files.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-2"
                >
                  {f.preview ? (
                    <img
                      src={f.preview}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.05]">
                      <FileText className="h-5 w-5 text-white/40" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] text-white/75">{f.file.name}</div>
                    <div className="text-[10px] text-white/35">{formatBytes(f.file.size)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(f.id)}
                    aria-label={`Remove ${f.file.name}`}
                    className="rounded-lg p-1.5 text-white/40 transition hover:bg-white/[0.06] hover:text-white/80"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={!canSend}
            className="rounded-xl border border-[var(--op-brand)]/40 bg-[var(--op-brand)]/10 px-4 py-2 text-sm font-medium text-[#a8bcff] transition hover:bg-[var(--op-brand)]/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {status === "sending" ? "Sending…" : "Send to support"}
          </button>
          {files.length > 0 && (
            <span className="flex items-center gap-1 text-[11px] text-white/35">
              <Paperclip className="h-3 w-3" />
              {files.length} file{files.length > 1 ? "s" : ""} attached
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
