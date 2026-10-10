import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getGoogleClientId } from "@/lib/env";

/**
 * "Sign in with Google" via Google Identity Services + supabase.auth.signInWithIdToken.
 *
 * Why not signInWithOAuth: that flow redirects through <project-ref>.supabase.co, so Google's
 * consent screen read "to continue to xxxx.supabase.co". Here Google's own button/popup runs on
 * our origin and hands back a signed ID token, which Supabase verifies and turns into a normal
 * session — the user never sees a Supabase host. Works on the free Supabase plan (no custom
 * domain needed).
 *
 * Setup outside code: the Google OAuth web client must list this origin under Authorized
 * JavaScript origins, and each Supabase project must list the client ID under Auth → Providers →
 * Google → Authorized Client IDs. The CSP (csp.server.ts) allows accounts.google.com/gsi/.
 *
 * Nonce: Google embeds the SHA-256 of the nonce we give it in the ID token; Supabase gets the raw
 * value and checks the hash, so a token can't be replayed into another session.
 */

const GSI_SRC = "https://accounts.google.com/gsi/client";

/** sessionStorage flag: the login page sent someone with no account to /signup. */
export const GOOGLE_NO_ACCOUNT_KEY = "ryzion.google_no_account";

type GsiButtonText = "signin_with" | "signup_with" | "continue_with";

type GsiCredentialResponse = { credential?: string };

type GsiId = {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
  prompt: () => void;
  cancel: () => void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GsiId } };
  }
}

let gsiLoading: Promise<GsiId> | null = null;

/** Load the GIS script once per page; resolves with google.accounts.id. */
function loadGsi(): Promise<GsiId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  if (!gsiLoading) {
    gsiLoading = new Promise<GsiId>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        const id = window.google?.accounts?.id;
        if (id) resolve(id);
        else reject(new Error("Google sign-in failed to start."));
      };
      script.onerror = () => {
        gsiLoading = null; // allow a retry on the next mount
        reject(new Error("Couldn't load Google sign-in. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return gsiLoading;
}

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A raw nonce for Supabase and its SHA-256 hex digest for Google. */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { raw, hashed };
}

export function GoogleSignInButton({
  text,
  oneTap = false,
  onSignedIn,
  onError,
  onBusyChange,
}: {
  /** Label on Google's button. */
  text: GsiButtonText;
  /** Also show One Tap ("Continue as …") in the corner. Login page only. */
  oneTap?: boolean;
  /** Called with the Supabase user once the session exists. */
  onSignedIn: (user: User) => void | Promise<void>;
  onError: (message: string) => void;
  /** True while the token is being exchanged for a session. */
  onBusyChange?: (busy: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  // The GIS callback is registered once per mount; keep the latest handlers in refs so a
  // re-render (new closures over form state, e.g. the chosen plan) is still what runs.
  const handlers = useRef({ onSignedIn, onError, onBusyChange });
  handlers.current = { onSignedIn, onError, onBusyChange };

  useEffect(() => {
    let cancelled = false;
    let gsi: GsiId | null = null;

    (async () => {
      try {
        const [id, nonce] = await Promise.all([loadGsi(), makeNonce()]);
        if (cancelled || !containerRef.current) return;
        gsi = id;

        id.initialize({
          client_id: getGoogleClientId(),
          nonce: nonce.hashed,
          context: text === "signup_with" ? "signup" : "signin",
          ux_mode: "popup",
          itp_support: true,
          use_fedcm_for_prompt: true,
          // Chrome: use the browser's own FedCM dialog for the button instead of a popup
          // window. The popup hands the token back via window.opener, and anything that
          // severs that link (some extensions, popups opened as tabs) leaves it stuck on a
          // blank accounts.google.com/gsi/transform page. Other browsers fall back to popup.
          use_fedcm_for_button: true,
          cancel_on_tap_outside: true,
          callback: async (res: GsiCredentialResponse) => {
            const h = handlers.current;
            if (!res.credential) {
              h.onError("Google didn't return an account. Please try again.");
              return;
            }
            h.onBusyChange?.(true);
            try {
              const { data, error } = await supabase.auth.signInWithIdToken({
                provider: "google",
                token: res.credential,
                nonce: nonce.raw,
              });
              if (error || !data.user) {
                h.onError(error?.message || "Google sign-in failed. Please try again.");
                return;
              }
              await h.onSignedIn(data.user);
            } catch (err) {
              h.onError(err instanceof Error ? err.message : "Google sign-in failed.");
            } finally {
              h.onBusyChange?.(false);
            }
          },
        });

        const width = Math.min(400, Math.max(200, containerRef.current.offsetWidth || 320));
        id.renderButton(containerRef.current, {
          type: "standard",
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text,
          logo_alignment: "center",
          width,
        });

        if (oneTap) id.prompt();
      } catch (err) {
        if (cancelled) return;
        setFailed(true);
        handlers.current.onError(
          err instanceof Error ? err.message : "Couldn't load Google sign-in.",
        );
      }
    })();

    return () => {
      cancelled = true;
      if (oneTap) gsi?.cancel();
    };
  }, [text, oneTap]);

  if (failed) return null;
  // Fixed height so the layout doesn't jump while Google's iframe loads.
  return <div ref={containerRef} className="flex h-11 w-full justify-center" />;
}
