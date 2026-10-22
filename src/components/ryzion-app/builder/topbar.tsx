"use client";

import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import {
  ArrowLeft,
  Check,
  Cloud,
  Eye,
  Loader2,
  Monitor,
  Pencil,
  Redo2,
  Rocket,
  Smartphone,
  Tablet,
  Undo2,
} from "lucide-react";
import { useBuilder, type Device } from "./use-builder";
import { canUseTemplate } from "@/lib/builder-types";
import { cn } from "@/lib/utils";

function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

const DEVICES: Array<{ id: Device; icon: any; label: string }> = [
  { id: "desktop", icon: Monitor, label: "Desktop" },
  { id: "tablet", icon: Tablet, label: "Tablet" },
  { id: "mobile", icon: Smartphone, label: "Mobile" },
];

export function Topbar() {
  const { state, dispatch, saveNow, applyTemplate, site, hasSecondSite, isPro, findTemplate } =
    useBuilder();
  const [publishing, setPublishing] = React.useState(false);
  const [justPublished, setJustPublished] = React.useState(false);
  const navigate = useNavigate();

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;

  async function handlePublish() {
    setPublishing(true);
    try {
      // Autosave first
      await saveNow();
      // Redirect to publish screen where payments and actual publish controls are checked
      navigate({ to: "/invitations/publish" });
    } catch (err) {
      console.error(err);
    } finally {
      setPublishing(false);
    }
  }

  const isPreviewMode =
    typeof window !== "undefined" && window.location.search.includes("previewTemplate");
  const previewTplId =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("previewTemplate")
      : null;
  const previewTpl = findTemplate(previewTplId);
  // A Premium design can be previewed by anyone but only applied on Invitation Pro.
  const previewLocked = Boolean(previewTpl && !canUseTemplate(previewTpl, isPro));

  return (
    <>
      {isPreviewMode && (
        <div className="bg-amber-500 text-black px-4 py-2 text-xs font-bold flex items-center justify-between z-50 shrink-0">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4" />
            <span>
              {previewLocked
                ? `PREVIEW ONLY — ${previewTpl?.name} is an Invitation Pro design. Nothing here is saved.`
                : "PREVIEW MODE — Showing template preview. Your actual draft remains unchanged until confirmed."}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!previewLocked && (
              <button
                onClick={async () => {
                  if (previewTplId) {
                    await applyTemplate(previewTplId);
                    // Drop ?previewTemplate but keep ?site, so a reload reopens the same website.
                    window.history.replaceState(
                      {},
                      "",
                      window.location.pathname + (site === 2 ? "?site=2" : ""),
                    );
                    void saveNow();
                  }
                }}
                aria-label="Confirm and apply previewed template"
                className="px-3 py-1 bg-black text-white rounded-lg font-bold text-xs hover:bg-neutral-800 transition"
              >
                Use This Template
              </button>
            )}
            <Link
              to="/invitations/templates"
              className="px-3 py-1 bg-black/20 text-black hover:bg-black/30 rounded-lg font-bold text-xs transition"
            >
              Exit Preview / Back to Marketplace
            </Link>
          </div>
        </div>
      )}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-white/10 bg-black/60 px-3 backdrop-blur-xl text-white">
        <Link
          to="/invitations"
          className="flex h-9 w-9 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="mr-2 hidden sm:block">
          <p className="text-sm font-semibold leading-tight">Website Builder</p>
          <p className="text-[10px] text-white/40">
            {state.doc.settings?.seoTitle || `Website ${site}`} ·{" "}
            {isPreviewMode ? "Preview Mode" : "Draft"}
          </p>
        </div>

        {/* Invitation Pro: switch between the two independent websites. Saves first so nothing
            typed in the last autosave window is lost. */}
        {hasSecondSite && (
          <div
            className="flex items-center gap-0.5 rounded-full bg-white/5 p-1"
            role="tablist"
            aria-label="Choose website"
          >
            {([1, 2] as const).map((n) => (
              <button
                key={n}
                role="tab"
                aria-selected={site === n}
                onClick={async () => {
                  if (site === n) return;
                  await saveNow();
                  navigate({
                    to: "/invitations/builder",
                    search: (n === 2 ? { site: 2 } : {}) as any,
                  });
                }}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                  site === n ? "bg-white text-black" : "text-white/60 hover:text-white",
                )}
              >
                Website {n}
              </button>
            ))}
          </div>
        )}

        {/* Undo / redo */}
        <div className="flex items-center gap-0.5 rounded-full bg-white/5 p-1">
          <button
            onClick={() => dispatch({ type: "undo" })}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (⌘Z)"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/55 transition-colors hover:text-white disabled:opacity-30"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => dispatch({ type: "redo" })}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (⇧⌘Z)"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/55 transition-colors hover:text-white disabled:opacity-30"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Device switcher */}
        <div
          className="mx-auto flex items-center gap-0.5 rounded-full bg-white/5 p-1"
          role="tablist"
          aria-label="Preview device"
        >
          {DEVICES.map((d) => (
            <button
              key={d.id}
              role="tab"
              aria-selected={state.device === d.id}
              aria-label={d.label}
              title={d.label}
              onClick={() => dispatch({ type: "device", device: d.id })}
              className={cn(
                "relative flex h-7 w-9 items-center justify-center rounded-full transition-colors",
                state.device === d.id ? "text-rose-400" : "text-white/60 hover:text-white",
              )}
            >
              {state.device === d.id && (
                <motion.span
                  layoutId="device-pill"
                  className="absolute inset-0 rounded-full bg-white/10 shadow-sm"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <d.icon className="relative h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        {/* Save state */}
        <button
          onClick={() => void saveNow()}
          disabled={previewLocked}
          className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-white/50 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none md:flex"
          title={
            previewLocked ? "Preview only — nothing is saved" : "Save now (⌘S) — autosaves every 3s"
          }
        >
          {previewLocked ? (
            // Locked Premium previews never save (saveNow returns early), so don't claim autosave.
            <>
              <Eye className="h-3 w-3" /> Preview only · not saved
            </>
          ) : state.saving ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-rose-400" /> Saving…
            </>
          ) : state.dirty ? (
            <>
              <Cloud className="h-3 w-3" /> Unsaved changes
            </>
          ) : state.savedAt ? (
            <>
              <Cloud className="h-3 w-3 text-emerald-500" />
              Saved {state.savedAt}
            </>
          ) : (
            <>
              <Cloud className="h-3 w-3" /> Autosave on
            </>
          )}
        </button>

        {/* Preview toggle */}
        <button
          onClick={() => dispatch({ type: "preview", on: !state.previewing })}
          className={cn(
            "flex h-9 items-center gap-1.5 rounded-full border px-4 text-xs font-medium transition-colors",
            state.previewing
              ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
              : "border-white/10 text-white/60 hover:text-white",
          )}
          aria-pressed={state.previewing}
        >
          {state.previewing ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {state.previewing ? "Edit" : "Preview"}
        </button>

        {/* Publish */}
        <button
          onClick={handlePublish}
          disabled={publishing}
          className="flex h-9 items-center gap-1.5 rounded-full bg-rose-500 hover:bg-rose-600 px-5 text-xs font-semibold text-white shadow-lg shadow-rose-500/25 transition-all disabled:opacity-60"
        >
          {publishing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : justPublished ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Rocket className="h-3.5 w-3.5" />
          )}
          {justPublished ? "Live!" : "Publish"}
        </button>
      </header>
    </>
  );
}
