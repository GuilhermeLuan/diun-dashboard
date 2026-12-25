"use client";

import { useEffect, useId, useRef, useState } from "react";
import alert from "./icons/alert.svg";
import check from "./icons/check-ink.svg";
import hide from "./icons/hide.svg";
import more from "./icons/more.svg";
import refresh from "./icons/refresh.svg";
import { Icon } from "./ui";

const ICONS = { alert, refresh, check, hide };
export type MenuItem = { icon: keyof typeof ICONS; label: string; note: string; disabled: boolean; run: () => void };

/** The "⋯" of a row. A disclosure, not an ARIA menu: its items are plain buttons reached by Tab. */
export function RowMenu({ title, items }: { title: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-expanded={open} aria-controls={id} aria-label={`Mais ações de ${title}`} onClick={() => setOpen((o) => !o)} className={`flex size-11 lg:size-9 cursor-pointer items-center justify-center rounded-lg ${open ? "bg-selected" : ""}`}>
        <Icon icon={more} />
      </button>
      {open && (
        <div id={id} className="absolute top-full right-0 z-20 mt-1 flex w-72 flex-col rounded-xl bg-surface p-1 shadow-popover">
          {items.map((item, i) => (
            <button
              key={item.icon}
              type="button"
              disabled={item.disabled}
              aria-labelledby={`${id}-${i}`}
              aria-describedby={`${id}-${i}-note`}
              onClick={() => {
                setOpen(false);
                item.run();
              }}
              className="flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 text-left hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Icon icon={ICONS[item.icon]} className="mt-0.5" />
              <span className="flex flex-col">
                <span id={`${id}-${i}`} className="text-sm leading-5 font-medium">{item.label}</span>
                <span id={`${id}-${i}-note`} className="text-[13px] leading-[18px] text-muted">{item.note}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
