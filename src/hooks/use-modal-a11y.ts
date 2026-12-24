import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const FIELD =
  'input:not([disabled]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),select:not([disabled]),textarea:not([disabled])';

/**
 * Keyboard and screen-reader basics for the app's hand-built dialogs and side panels: Escape
 * closes, focus moves into the dialog (its first field) and stays there on Tab, and goes back to
 * what opened it on close. Spread `dialogProps` on the panel so it is announced as a modal dialog.
 *
 * The CRM lead panel, Record Payment, Calendar's new event, task edit and team invite ignored
 * Escape, had no role="dialog" and left focus behind the overlay (QA 25 Dec, ISSUE-059).
 */
export function useModalA11y<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose: () => void,
  opts: { labelledBy?: string; label?: string; focusFirstField?: boolean } = {},
) {
  const ref = useRef<T | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const focusField = opts.focusFirstField !== false;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const node = ref.current;
      if (!node || node.contains(document.activeElement)) return;
      const first =
        (focusField ? node.querySelector<HTMLElement>(FIELD) : null) ??
        node.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? node).focus({ preventScroll: true });
    }, 0);

    const isTopmost = () => {
      const open = document.querySelectorAll('[data-modal-a11y="open"]');
      return open.length === 0 || open[open.length - 1] === ref.current;
    };

    const onKey = (e: KeyboardEvent) => {
      const node = ref.current;
      if (!node || !isTopmost()) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (items.length === 0) {
        e.preventDefault();
        node.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || !node.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !node.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [open, focusField]);

  return {
    ref,
    dialogProps: {
      role: "dialog" as const,
      "aria-modal": true as const,
      tabIndex: -1,
      "data-modal-a11y": open ? "open" : "closed",
      ...(opts.labelledBy ? { "aria-labelledby": opts.labelledBy } : {}),
      ...(opts.label ? { "aria-label": opts.label } : {}),
    },
  };
}
