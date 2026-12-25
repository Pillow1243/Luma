import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { RefreshCw, X } from "lucide-react";
import { useI18n } from "../lib/i18n";

/**
 * The service worker `skipWaiting()`s on install, so a new deploy can take over
 * while the tab is still running the previous bundle. Without this banner the
 * user could keep using stale code for hours.
 */
export function UpdateBanner() {
  const { lang } = useI18n();
  const tr = (en: string, fa: string) => (lang === "fa" ? fa : en);
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onReady = () => setReady(true);
    window.addEventListener("luma:update-ready", onReady);
    return () => window.removeEventListener("luma:update-ready", onReady);
  }, []);

  return (
    <AnimatePresence>
      {ready && !dismissed && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="glass-strong fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[650] mx-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-[13px] shadow-glow"
        >
          <RefreshCw className="h-4 w-4 shrink-0 text-luma-300" aria-hidden="true" />
          <span className="flex-1 text-slate-200">
            {tr("A new version of Luma is ready.", "نسخهٔ جدید لوما آماده است.")}
          </span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary px-3 py-1.5 text-[12px]"
          >
            {tr("Reload", "بازخوانی")}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={tr("Dismiss", "بستن")}
            className="rounded-lg p-1 text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
