"use client";

import * as React from "react";
import { Loader2, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { uploadBuilderAsset } from "./upload-asset";
import { toIsoDate } from "@/lib/date-parse";

/** Compact labeled row used throughout the properties panel. */
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted-foreground/70">{hint}</span>}
    </label>
  );
}

const inputCls =
  "h-9 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-sm transition-all placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TextControl({
  value,
  onChange,
  placeholder,
  multiline,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={3}
        className={cn(inputCls, "h-auto py-2 leading-relaxed")}
      />
    );
  }
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={inputCls}
    />
  );
}

export function NumberControl({
  value,
  onChange,
  min = 0,
  max = 200,
  step = 1,
  unit,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-[hsl(var(--primary))]"
      />
      <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
        {value}
        {unit}
      </span>
    </div>
  );
}

export function ColorControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const isHex = /^#([0-9a-f]{3}){1,2}$/i.test(value);
  return (
    <div className="flex items-center gap-2">
      <span
        className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-input shadow-sm"
        style={{ background: value || "transparent" }}
      >
        <input
          type="color"
          value={isHex ? value : "#888888"}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label="Pick color"
        />
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="#d4a53f"
        className={inputCls}
      />
      {value && (
        <button
          onClick={() => onChange("")}
          className="text-muted-foreground hover:text-foreground"
          aria-label="Clear color"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function SelectControl<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string } | T>;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={cn(inputCls, "cursor-pointer")}
    >
      {options.map((o) => {
        const opt = typeof o === "string" ? { value: o, label: o } : o;
        return (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        );
      })}
    </select>
  );
}

export function ToggleControl({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="flex w-full items-center justify-between rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm transition-colors hover:bg-secondary/40"
    >
      <span>{label}</span>
      <span
        className={cn(
          "relative h-5 w-9 rounded-full transition-colors",
          value ? "bg-primary" : "bg-muted",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform",
            value ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

/**
 * A date with an optional time, stored as "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm". Replaces a free-text
 * box where "06/12/2026" was read month-first and counted down to the wrong day. A value typed
 * before this control existed is shown when it can be read, and flagged when it can't.
 */
export function DateTimeControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const raw = value.trim();
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
  const date = iso?.[1] ?? toIsoDate(raw) ?? "";
  const time = iso?.[2] ?? "";
  const emit = (d: string, t: string) => onChange(d ? (t ? `${d}T${t}` : d) : "");
  return (
    <div>
      <div className="flex gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => emit(e.target.value, time)}
          className={cn(inputCls, "min-w-0 flex-1")}
          aria-label="Date"
        />
        <input
          type="time"
          value={time}
          disabled={!date}
          onChange={(e) => emit(date, e.target.value)}
          className={cn(inputCls, "w-28 shrink-0 disabled:opacity-50")}
          aria-label="Time (optional)"
        />
      </div>
      {raw && !date && (
        <p className="mt-1 text-[11px] text-amber-500">
          Couldn&apos;t read &ldquo;{raw}&rdquo;. Pick the date above.
        </p>
      )}
    </div>
  );
}

/** URL input + upload to storage for images, video, audio. */
export function MediaControl({
  value,
  onChange,
  accept = "image/*",
  placeholder = "https://…",
}: {
  value: string;
  onChange: (v: string) => void;
  accept?: string;
  placeholder?: string;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function pick(file: File) {
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadBuilderAsset(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={inputCls}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-muted-foreground shadow-sm transition-colors hover:text-foreground disabled:opacity-50"
          aria-label="Upload file"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void pick(f);
            e.target.value = "";
          }}
        />
      </div>
      {value && accept.startsWith("image") && (
        <img src={value} alt="" className="mt-2 h-20 w-full rounded-lg object-cover" />
      )}
      {error && <p className="mt-1 text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

/** Collapsible group in the properties panel. */
export function PanelGroup({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="group border-b border-border/60 pb-4 pt-3 last:border-0">
      <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold uppercase tracking-wider text-foreground/80 marker:hidden">
        {title}
        <span className="text-muted-foreground transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}
