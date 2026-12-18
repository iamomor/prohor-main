"use client";

import {
  useEffect,
  useRef,
  type ReactNode,
} from "react";

type AppDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The id of the heading element that labels this dialog. */
  labelledBy: string;
  children: ReactNode;
  className?: string;
  /**
   * The element to focus when the dialog closes. Defaults to whatever had focus
   * when it opened. Pass it explicitly when the opener may not hold focus
   * (Safari does not focus buttons on click).
   */
  returnFocusTo?: HTMLElement | null;
  /** Skip the default size and surface classes so a caller can style the dialog itself. */
  bare?: boolean;
  /** Keep the same content mounted when a responsive dialog is shown inline. */
  inline?: boolean;
};

/**
 * AppDialog — an accessible modal dialog using the native <dialog> element.
 *
 * Behaviour:
 * - Opens with showModal() and renders over the top layer; Tab and Shift+Tab wrap inside.
 * - Closes on Escape (native dialog behaviour).
 * - Locks background scrolling while open and restores the exact scroll position.
 * - Returns focus to the trigger element when closed, without scrolling the page.
 *
 * Usage:
 *   const [open, setOpen] = useState(false);
 *   const triggerRef = useRef<HTMLButtonElement>(null);
 *   <button ref={triggerRef} onClick={() => setOpen(true)}>Open</button>
 *   <AppDialog open={open} onClose={() => setOpen(false)} labelledBy="dialog-title">
 *     <h2 id="dialog-title">Settings</h2>
 *     ...
 *   </AppDialog>
 */
export function AppDialog({
  open,
  onClose,
  labelledBy,
  children,
  className = "",
  returnFocusTo,
  bare = false,
  inline = false,
}: AppDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<Element | null>(null);
  const explicitReturn = useRef<HTMLElement | null>(null);

  useEffect(() => {
    explicitReturn.current = returnFocusTo ?? null;
  }, [returnFocusTo]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (inline) {
      dialog.setAttribute("open", "");
      return () => dialog.removeAttribute("open");
    }
    if (open) {
      // Remember where focus was before opening
      returnFocusRef.current = document.activeElement;
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      const root = document.documentElement;
      const prevBodyOverflow = document.body.style.overflow;
      const prevRootOverflow = root.style.overflow;
      const prevGutter = root.style.scrollbarGutter;
      // Keep the page from shifting sideways when the scrollbar disappears.
      if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = "stable";
      document.body.style.overflow = "hidden";
      root.style.overflow = "hidden";
      if (!dialog.open) dialog.showModal();
      return () => {
        document.body.style.overflow = prevBodyOverflow;
        root.style.overflow = prevRootOverflow;
        root.style.scrollbarGutter = prevGutter;
        if (dialog.open) dialog.close();
        // Only restore while the dialog is still on this page (not after navigating away).
        if (dialog.isConnected && (window.scrollX !== scrollX || window.scrollY !== scrollY)) {
          window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
        }
        // Return focus to the trigger element
        const target = explicitReturn.current?.isConnected
          ? explicitReturn.current
          : returnFocusRef.current;
        if (target?.isConnected && typeof (target as HTMLElement).focus === "function") {
          (target as HTMLElement).focus({ preventScroll: true });
        }
      };
    }
  }, [open, inline]);

  function handleCancel(e: React.SyntheticEvent<HTMLDialogElement>) {
    // Native Escape key fires cancel; we intercept to run our close handler
    e.preventDefault();
    onClose();
  }

  // Native modal dialogs let Tab leave for the browser's own controls; keep it inside.
  function handleKeyDown(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.key !== "Tab" || !dialogRef.current) return;
    // A nested confirmation owns its own focus cycle while it is open.
    if (e.target instanceof Element && e.target.closest("dialog") !== dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])',
      ),
    ).filter(element => !element.closest("[inert]") && element.getClientRects().length > 0 && !element.closest("dialog:not([open])"));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function handleBackdropClick(e: React.MouseEvent<HTMLDialogElement>) {
    // Click on the <dialog> element itself (not its contents) = backdrop click
    if (e.target === dialogRef.current) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={inline ? undefined : labelledBy}
      role={inline ? "presentation" : undefined}
      aria-modal={inline ? undefined : true}
      onCancel={inline ? undefined : handleCancel}
      onKeyDown={inline ? undefined : handleKeyDown}
      onClick={inline ? undefined : handleBackdropClick}
      className={[
        bare
          ? ""
          : [
              // Base dialog reset
              "m-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-hero border border-pro-border",
              "bg-pro-elevated p-0 text-pro-text shadow-pro-3",
              // Backdrop via native ::backdrop
              "backdrop:bg-pro-scrim backdrop:backdrop-blur-sm",
              // Open animation respects reduced motion
              "open:animate-none",
            ].join(" "),
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </dialog>
  );
}
