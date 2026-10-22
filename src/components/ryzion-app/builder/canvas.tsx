"use client";

import * as React from "react";
import { Reorder, useDragControls } from "motion/react";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, GripVertical, Trash2 } from "lucide-react";
import { SECTION_META, type BuilderSection } from "@/lib/builder-types";
import { SectionView, SectionList, type Device } from "./section-renderer";
import { SiteShell } from "./site-shell";
import { useBuilder } from "./use-builder";
import { cn } from "@/lib/utils";

const DEVICE_WIDTH: Record<Device, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

function CanvasSection({ section, device }: { section: BuilderSection; device: Device }) {
  const { state, dispatch } = useBuilder();
  const controls = useDragControls();
  const selected = state.selectedId === section.id;

  return (
    <Reorder.Item
      value={section.id}
      dragListener={false}
      dragControls={controls}
      layout="position"
      className="group/section relative"
    >
      {/* Click-capture + selection chrome. The rendered section stays inert while editing. */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`Edit ${section.title || SECTION_META[section.type].label} section`}
        data-section-id={section.id}
        onClick={() => dispatch({ type: "select", id: section.id })}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            dispatch({ type: "select", id: section.id });
          }
        }}
        className={cn(
          "relative cursor-pointer outline-none transition-shadow",
          selected
            ? "ring-2 ring-inset ring-[hsl(var(--primary))]"
            : "hover:ring-2 hover:ring-inset hover:ring-[hsl(var(--primary))]/35",
          !section.isVisible && "opacity-40",
        )}
      >
        <div className="pointer-events-none">
          <SectionView section={section} theme={state.doc.theme} editing device={device} />
        </div>

        {/* Type badge */}
        <span
          className={cn(
            "absolute left-2 top-2 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur transition-opacity",
            selected ? "opacity-100" : "opacity-0 group-hover/section:opacity-100",
          )}
        >
          {section.title || SECTION_META[section.type].label}
          {!section.isVisible && " · hidden"}
        </span>

        {/* Floating toolbar */}
        <div
          className={cn(
            "absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-full bg-black/60 p-1 backdrop-blur transition-opacity",
            selected ? "opacity-100" : "opacity-0 group-hover/section:opacity-100",
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onPointerDown={(e) => controls.start(e)}
            className="cursor-grab rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white active:cursor-grabbing"
            aria-label="Drag to reorder"
            title="Drag to reorder"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => dispatch({ type: "move-section", id: section.id, dir: -1 })}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Move up"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => dispatch({ type: "move-section", id: section.id, dir: 1 })}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Move down"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => dispatch({ type: "duplicate-section", id: section.id })}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Duplicate section"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() =>
              dispatch({
                type: "patch-section",
                id: section.id,
                patch: { isVisible: !section.isVisible },
              })
            }
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label={section.isVisible ? "Hide section" : "Show section"}
          >
            {section.isVisible ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={() => dispatch({ type: "remove-section", id: section.id })}
            className="rounded-full p-1.5 text-white/80 hover:bg-red-500/60 hover:text-white"
            aria-label="Delete section"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Reorder.Item>
  );
}

export function Canvas() {
  const { state, dispatch } = useBuilder();
  const { doc, device, previewing } = state;

  return (
    <div
      className="relative flex-1 overflow-y-auto bg-secondary/40 dark:bg-black/30"
      role="region"
      aria-label="Canvas"
    >
      <div
        className="mx-auto my-6 overflow-hidden shadow-2xl transition-[max-width] duration-300"
        style={{ maxWidth: DEVICE_WIDTH[device], borderRadius: device === "desktop" ? 12 : 28 }}
      >
        {previewing ? (
          <SiteShell document={doc} className="ei-site min-h-[60vh]">
            <SectionList sections={doc.sections} theme={doc.theme} device={device} />
          </SiteShell>
        ) : (
          <SiteShell document={doc} disableEffects className="ei-site min-h-[60vh]">
            <Reorder.Group
              axis="y"
              values={doc.sections.map((s) => s.id)}
              onReorder={(ids) => dispatch({ type: "reorder", ids: ids as string[] })}
            >
              {doc.sections.map((s) => (
                <CanvasSection key={s.id} section={s} device={device} />
              ))}
            </Reorder.Group>
            {doc.sections.length === 0 && (
              <div className="flex min-h-[60vh] items-center justify-center">
                <p className="text-sm" style={{ color: "var(--site-muted)" }}>
                  Add your first section from the left panel ✨
                </p>
              </div>
            )}
          </SiteShell>
        )}
      </div>
    </div>
  );
}
