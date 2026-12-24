import type { HTMLAttributes, ReactNode } from "react";
import { useModalA11y } from "@/hooks/use-modal-a11y";

/**
 * The panel of a hand-built dialog: Escape closes it, focus moves in and stays in, and it is
 * announced as a modal dialog (QA 25 Dec, ISSUE-059). Render it only while the dialog is open.
 */
export function A11yDialog({
  onClose,
  label,
  labelledBy,
  focusFirstField,
  children,
  ...rest
}: {
  onClose: () => void;
  label?: string;
  labelledBy?: string;
  focusFirstField?: boolean;
  children: ReactNode;
} & HTMLAttributes<HTMLDivElement>) {
  const { ref, dialogProps } = useModalA11y<HTMLDivElement>(true, onClose, {
    label,
    labelledBy,
    focusFirstField,
  });
  return (
    <div ref={ref} {...dialogProps} {...rest}>
      {children}
    </div>
  );
}
