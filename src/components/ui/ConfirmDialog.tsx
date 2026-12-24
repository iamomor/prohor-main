"use client";

import { useId } from "react";
import { AppButton } from "./AppButton";
import { AppDialog } from "./AppDialog";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * In-app confirmation for destructive actions, built on the existing
 * AppDialog/AppButton pattern (same layout and tokens as other dialogs).
 * Native window.confirm is not used: it can be auto-dismissed by
 * automation and does not follow the app language or text-size settings.
 * Escape/backdrop cancel via AppDialog; focus starts on Cancel so an
 * accidental Enter never deletes, and returns to the trigger on close.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const id = useId();

  return (
    <AppDialog
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      labelledBy={`${id}-title`}
    >
      <div className="grid gap-4 p-6">
        <h2 id={`${id}-title`} className="text-xl font-semibold text-pro-text">{title}</h2>
        <p id={`${id}-body`} className="leading-relaxed text-pro-muted">{body}</p>
        <div className="flex flex-wrap gap-3">
          <AppButton autoFocus variant="secondary" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </AppButton>
          <AppButton
            variant="primary"
            disabled={busy}
            aria-describedby={`${id}-body`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AppButton>
        </div>
      </div>
    </AppDialog>
  );
}
