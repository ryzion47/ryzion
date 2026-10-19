"use client";

import * as React from "react";
import { Music, VolumeX } from "lucide-react";
import type { BuilderDocument, WebsiteTheme } from "@/lib/builder-types";
import { cn } from "@/lib/utils";
import { Petals, Confetti, Fireworks } from "./effects";
import { ORNAMENT_VARS, PageOrnaments } from "./ornaments";

function sanitizeCss(raw: string): string {
  let css = raw;

  // 1. Decode CSS escape sequences FIRST, so a blocklist can't be slipped past with them
  //    (e.g. `\65 xpression(`, `@\69 mport`, `url(\6a avascript:…)`). CSS allows any character
  //    to be written as `\<hex>` (optionally whitespace-terminated) or `\<char>`; a browser
  //    decodes these before acting on them, so we must too before matching.
  css = css.replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex) => {
    try {
      return String.fromCodePoint(parseInt(hex, 16));
    } catch {
      return "";
    }
  });
  css = css.replace(/\\([^\r\n0-9a-fA-F])/g, "$1");

  // 2. Strip anything that could break out of the <style> element entirely.
  css = css.replace(/<\/?[a-z][^>]*>/gi, "");

  // 3. Neutralize active-content and network vectors. `url()` is the important one: even
  //    without javascript:, an external url() (background image, @font-face) exfiltrates the
  //    visitor's IP/referrer and can be used for tracking. Only allow same-origin, data: and
  //    the app's own CDN; anything else becomes an inert reference.
  css = css.replace(/expression\s*\(/gi, "");
  css = css.replace(/@import\b/gi, "");
  css = css.replace(/url\s*\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (_m, _q, ref: string) => {
    const v = ref.trim();
    const allowed =
      v.startsWith("/") ||
      v.startsWith("#") ||
      v.startsWith("data:image/") ||
      /^https:\/\/([a-z0-9-]+\.)?ryzionos\.com\//i.test(v);
    return allowed ? `url("${v.replace(/["\\]/g, "")}")` : "url(about:invalid)";
  });

  return css;
}

/** Google Fonts loader for the curated builder font list. */
export function useSiteFonts(theme: WebsiteTheme, extra: string[] = []) {
  React.useEffect(() => {
    const families = Array.from(
      new Set([theme.fonts.display, theme.fonts.body, ...extra].filter(Boolean)),
    );
    const id = "ei-site-fonts";
    const href = `https://fonts.googleapis.com/css2?${families
      .map((f) => `family=${encodeURIComponent(f)}:wght@400;500;600;700`)
      .join("&")}&display=swap`;
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }, [theme.fonts.display, theme.fonts.body, extra]);
}

export function themeVars(theme: WebsiteTheme): React.CSSProperties {
  return {
    ["--site-bg" as string]: theme.colors.background,
    ["--site-surface" as string]: theme.colors.surface,
    ["--site-text" as string]: theme.colors.text,
    ["--site-muted" as string]: theme.colors.muted,
    ["--site-primary" as string]: theme.colors.primary,
    ["--site-accent" as string]: theme.colors.accent,
    // Gold for ornate frames and lanterns; themes without one fall back to their accent.
    ["--site-metallic" as string]: theme.colors.metallic || theme.colors.accent,
    ["--site-display" as string]: `'${theme.fonts.display}', serif`,
    ["--site-body" as string]: `'${theme.fonts.body}', sans-serif`,
    ["--site-btn-radius" as string]:
      theme.buttonStyle === "pill" ? "999px" : theme.buttonStyle === "rounded" ? "14px" : "2px",
    background: "var(--site-bg)",
    color: "var(--site-text)",
    fontFamily: "var(--site-body)",
  };
}

/**
 * Shared container for the event site.
 */
export function SiteShell({
  document: doc,
  children,
  disableEffects,
  className,
}: {
  document: Pick<BuilderDocument, "theme" | "settings">;
  children: React.ReactNode;
  disableEffects?: boolean;
  className?: string;
}) {
  const { theme } = doc;
  const settings = doc.settings ?? {};
  useSiteFonts(theme);
  const [musicOn, setMusicOn] = React.useState(false);
  const audioRef = React.useRef<HTMLAudioElement>(null);

  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (musicOn) void el.play().catch(() => setMusicOn(false));
    else el.pause();
  }, [musicOn]);

  const ornament = theme.ornament ?? "none";
  const ornate = ornament !== "none";

  return (
    <div
      className={cn(className, ornate && "relative isolate overflow-hidden")}
      // The ornament tints are set on every site: a plain theme can still show an event
      // illustration the couple picked.
      style={{ ...themeVars(theme), ...ORNAMENT_VARS }}
    >
      {/* Page-level decoration of ornate themes: corners, garlands and a soft blush wash. Drawn
          before the sections so section content always paints on top of it. */}
      {ornate && <PageOrnaments ornament={ornament} />}
      {!disableEffects && theme.effect === "petals" && <Petals count={14} />}
      {!disableEffects && theme.effect === "confetti" && <Confetti />}
      {!disableEffects && theme.effect === "fireworks" && <Fireworks />}

      {settings.musicUrl && !disableEffects && (
        <>
          <audio ref={audioRef} src={settings.musicUrl} loop preload="none" />
          <button
            onClick={() => setMusicOn((v) => !v)}
            aria-label={musicOn ? "Pause music" : "Play music"}
            aria-pressed={musicOn}
            className="fixed bottom-5 right-5 z-40 flex h-11 w-11 items-center justify-center border shadow-lg backdrop-blur transition-transform hover:scale-105"
            style={{
              borderRadius: "999px",
              background: "color-mix(in srgb, var(--site-surface) 80%, transparent)",
              borderColor: "color-mix(in srgb, var(--site-text) 15%, transparent)",
              color: "var(--site-primary)",
            }}
          >
            {musicOn ? <span className="text-xs">🔊</span> : <span className="text-xs">🔇</span>}
          </button>
        </>
      )}

      {theme.customCss && (
        <style dangerouslySetInnerHTML={{ __html: sanitizeCss(theme.customCss) }} />
      )}
      {children}
    </div>
  );
}
