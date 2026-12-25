import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquarePlus, Search, type LucideIcon } from "lucide-react";
import { chatTitle } from "../lib/data";
import { normalizeSearch as normalize } from "../lib/format";
import type { ChatSummary } from "../lib/types";
import { useI18n } from "../lib/i18n";

export type PaletteAction = {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
};

type Item =
  | { kind: "chat"; id: string; label: string; sub: string; run: () => void }
  | { kind: "action"; id: string; label: string; icon: LucideIcon; run: () => void };

/**
 * Ctrl/Cmd+K palette.
 *
 * Power users asked for a way to jump between chats without tabbing through the
 * sidebar; on a phone keyboard it also reaches actions that live behind the
 * profile menu. Everything is keyboard-operable and announced through
 * `role="listbox"` + `aria-activedescendant`.
 */
export default function CommandPalette({
  open,
  onClose,
  chats,
  meId,
  actions,
  onSelectChat,
}: {
  open: boolean;
  onClose: () => void;
  chats: ChatSummary[];
  meId: string;
  actions: PaletteAction[];
  onSelectChat: (chatId: string) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const baseId = useId();

  useEffect(() => {
    if (!open) {
      setQuery("");
      setCursor(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const q = normalize(query);
    const chatItems: Item[] = chats
      .map((summary) => ({
        summary,
        label: chatTitle(summary, meId),
        sub: summary.lastMessage?.body ?? "",
      }))
      .filter(({ label, sub }) => !q || normalize(label).includes(q) || normalize(sub).includes(q))
      .slice(0, 8)
      .map(({ summary, label, sub }) => ({
        kind: "chat" as const,
        id: `chat:${summary.chat.id}`,
        label,
        sub: sub.slice(0, 60),
        run: () => onSelectChat(summary.chat.id),
      }));

    const actionItems: Item[] = actions
      .filter((action) => !q || normalize(action.label).includes(q))
      .map((action) => ({ kind: "action" as const, ...action }));

    return [...chatItems, ...actionItems];
  }, [actions, chats, meId, onSelectChat, query]);

  useEffect(() => {
    setCursor((c) => (items.length ? Math.min(c, items.length - 1) : 0));
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);

  function run(item: Item | undefined) {
    if (!item) return;
    onClose();
    // Let the dialog unmount before navigating so focus does not jump twice.
    window.setTimeout(item.run, 0);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!items.length) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setCursor((c) => (c + delta + items.length) % items.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      run(items[cursor]);
    }
  }

  const firstActionIndex = items.findIndex((item) => item.kind === "action");

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t("commandPalette")}
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.14 }}
            onKeyDown={onKeyDown}
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/12 bg-[#140f24]/95 shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCursor(0);
                }}
                placeholder={t("palettePlaceholder")}
                aria-label={t("palettePlaceholder")}
                aria-controls={`${baseId}-list`}
                aria-activedescendant={items.length ? `${baseId}-item-${cursor}` : undefined}
                className="w-full bg-transparent text-[14px] text-white outline-none placeholder:text-slate-500"
              />
              <kbd className="hidden shrink-0 rounded-md border border-white/15 px-1.5 py-0.5 text-[10px] text-slate-400 sm:block">
                Esc
              </kbd>
            </div>

            <div
              ref={listRef}
              id={`${baseId}-list`}
              role="listbox"
              aria-label={t("commandPalette")}
              className="max-h-[52vh] overflow-y-auto p-2"
            >
              {!items.length && (
                <p className="px-3 py-6 text-center text-[12px] text-slate-400">
                  {t("paletteNoResults")}
                </p>
              )}
              {items.map((item, index) => {
                const sectionStart =
                  index === 0
                    ? true
                    : item.kind !== items[index - 1].kind
                      ? true
                      : index === firstActionIndex;
                return (
                  <div key={item.kind === "chat" ? item.id : `action:${item.id}`}>
                    {sectionStart && (
                      <p className="px-2 pb-1 pt-2 text-[10px] uppercase tracking-wide text-slate-500">
                        {item.kind === "chat" ? t("paletteChats") : t("paletteActions")}
                      </p>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === cursor}
                      id={`${baseId}-item-${index}`}
                      data-index={index}
                      onMouseEnter={() => setCursor(index)}
                      onClick={() => run(item)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start transition-colors ${
                        index === cursor ? "bg-luma-500/25 text-white" : "text-slate-200 hover:bg-white/5"
                      }`}
                    >
                      {item.kind === "chat" ? (
                        <MessageSquarePlus className="h-4 w-4 shrink-0 text-luma-300" aria-hidden="true" />
                      ) : (
                        <item.icon className="h-4 w-4 shrink-0 text-luma-300" aria-hidden="true" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px]">{item.label}</span>
                        {item.kind === "chat" && item.sub && (
                          <span className="block truncate text-[11px] text-slate-500">{item.sub}</span>
                        )}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>

            <p className="border-t border-white/10 px-4 py-2 text-[10.5px] text-slate-500">
              {t("paletteHint")}
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
