/**
 * App-native confirmation dialog — the replacement for `window.confirm()` / `alert()`.
 *
 * Native browser dialogs ("localhost:3001 says…") break the product's look and cannot be
 * themed. Every destructive or blocking confirmation in the app must go through this instead.
 *
 * Usage:
 *   const confirm = useConfirm();
 *   const ok = await confirm({ title: 'Delete package "X"?', confirmLabel: "Delete", destructive: true });
 *   if (ok) doTheThing();
 *
 * A single <ConfirmProvider> is mounted at the root, so any component can call useConfirm()
 * without wiring its own dialog state. The promise resolves true on confirm, false on cancel
 * or dismiss.
 */

import * as React from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export type ConfirmOptions = {
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for deletes and other irreversible actions. */
  destructive?: boolean;
};

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = React.createContext<ConfirmFn | null>(null);

export function useConfirm(): ConfirmFn {
  const ctx = React.useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used within a <ConfirmProvider>");
  return ctx;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [opts, setOpts] = React.useState<ConfirmOptions | null>(null);
  const resolverRef = React.useRef<((v: boolean) => void) | null>(null);

  const confirm = React.useCallback<ConfirmFn>((options) => {
    setOpts(options);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const settle = React.useCallback((value: boolean) => {
    setOpen(false);
    resolverRef.current?.(value);
    resolverRef.current = null;
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          // Dismissing via overlay/escape resolves as "cancelled".
          if (!next) settle(false);
        }}
      >
        <AlertDialogContent className="max-w-md rounded-2xl border-white/10 bg-neutral-900 text-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-white">
              {opts?.title}
            </AlertDialogTitle>
            {opts?.description && (
              <AlertDialogDescription className="text-sm text-white/60">
                {opts.description}
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            {/* Radix AlertDialogCancel/Action instead of bare <button>s: they live inside the
                dialog's focus scope and are wired as the dialog's cancel/confirm controls, so the
                click always lands and dismisses. Plain buttons could be left outside that scope
                (the "Cancel can't be clicked" report). */}
            <AlertDialogCancel
              onClick={() => settle(false)}
              className="mt-0 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              {opts?.cancelLabel ?? "Cancel"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => settle(true)}
              className={cn(
                "rounded-xl px-4 py-2 text-xs font-semibold transition",
                opts?.destructive
                  ? "bg-rose-500/90 text-white hover:bg-rose-500"
                  : "bg-white text-black hover:bg-white/90",
              )}
            >
              {opts?.confirmLabel ?? "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}
