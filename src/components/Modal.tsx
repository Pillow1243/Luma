import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useCallback, useEffect, useId, useRef } from "react";
import { useI18n } from "../lib/i18n";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible dialog shell.
 *
 * Before this, the markup was a styled `<div>`: screen readers were not told a
 * dialog had opened, Tab walked straight out into the page behind it, and
 * closing it dropped focus onto `<body>`. It now exposes `role="dialog"`,
 * labels itself, traps Tab/Shift+Tab, focuses the first control on open and
 * restores the previously focused element on close (WCAG 2.4.3, 4.1.2).
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-md",
  footer,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  footer?: React.ReactNode;
  /** Override the accessible name element when a custom header is rendered. */
  labelledBy?: string;
}) {
  const { dir } = useI18n();
  const autoId = useId();
  const titleId = labelledBy ?? `dialog-title-${autoId}`;
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  // Callers pass inline `onClose` arrows, so the handler identity changes on
  // every parent render. Keep it in a ref: the effect must run on open/close
  // only, otherwise focus is yanked back to the first control while typing.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const focusables = useCallback((): HTMLElement[] => {
    const root = panelRef.current;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (!items.length) {
        e.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active ? panelRef.current?.contains(active) : false;
      if (!inside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      }
    };

    window.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Move focus into the dialog once it has been painted.
    const raf = requestAnimationFrame(() => {
      const items = focusables();
      (items[0] ?? panelRef.current)?.focus();
    });

    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
      cancelAnimationFrame(raf);
      restoreRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[150] grid place-items-center p-4" dir={dir}>
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-luma-ink/70 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className={`glass-panel relative z-10 w-full ${maxWidth} max-h-[88vh] overflow-y-auto rounded-[28px] no-scrollbar focus:outline-none`}
          >
            <div className="relative z-10 flex items-start justify-between gap-4 border-b border-white/[0.07] px-5 py-4">
              <div>
                <h2 id={titleId} className="text-[17px] font-semibold tracking-tight text-white">
                  {title}
                </h2>
                {subtitle && <p className="mt-0.5 text-[13px] text-slate-400">{subtitle}</p>}
              </div>
              <button type="button" onClick={onClose} className="btn-icon h-9 w-9" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative z-10 px-5 py-5">{children}</div>
            {footer && (
              <div className="relative z-10 border-t border-white/[0.07] px-5 py-4">{footer}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
