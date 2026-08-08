"use client";

import * as React from "react";
import { Music, VolumeX } from "lucide-react";
import type { BuilderDocument, WebsiteTheme } from "@/lib/builder-types";
import { Petals, Confetti, Fireworks } from "./effects";

function sanitizeCss(raw: string): string {
  let css = raw;
  // Strip anything that could break out of a <style> tag
  css = css.replace(/<\/?[a-z][^>]*>/gi, "");
  // Remove CSS expressions (IE) and javascript: URLs
  css = css.replace(/expression\s*\(/gi, "");
  css = css.replace(/url\s*\(\s*["']?\s*javascript:/gi, "url(about:invalid");
  // Remove @import to prevent loading external stylesheets
  css = css.replace(/@import\b/gi, "");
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
  viewType,
}: {
  document: Pick<BuilderDocument, "theme" | "settings">;
  children: React.ReactNode;
  disableEffects?: boolean;
  className?: string;
  viewType?: "bride" | "groom" | "combined";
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

  return (
    <div className={className} style={themeVars(theme)}>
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
