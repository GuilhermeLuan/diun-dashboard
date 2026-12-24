"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A native modal dialog: a centred card, a bottom sheet on a phone. Escape closes it. */
export function Modal({ labelledBy, onClose, children }: { labelledBy: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onClose={onClose}
      className="fixed mx-0 mt-auto mb-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-surface text-ink shadow-popover backdrop:bg-ink/50 md:m-auto md:w-[560px] md:rounded-2xl"
    >
      <div className="flex flex-col gap-5 p-5 pb-8 md:p-8 md:pb-6">
        <span aria-hidden className="h-1 w-9 self-center rounded-full bg-line md:hidden" />
        {children}
      </div>
    </dialog>
  );
}

export function Meta({ items }: { items: [string, ReactNode, string?][] }) {
  return (
    <dl className="flex flex-col gap-3 text-[13px] leading-[18px] md:gap-2">
      {items.map(([k, v, className = ""]) => (
        <div key={k} className={`flex flex-col md:flex-row md:gap-4 ${className}`}>
          <dt className="shrink-0 text-muted md:w-[152px]">{k}</dt>
          <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Ack({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm font-medium max-md:min-h-11">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 shrink-0 accent-ink" />
      {children}
    </label>
  );
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">{children}</div>;
}
