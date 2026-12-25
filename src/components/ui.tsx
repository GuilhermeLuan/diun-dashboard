import type { ButtonHTMLAttributes, ReactNode } from "react";
import alert from "./icons/alert.svg";
import arrow from "./icons/arrow.svg";
import check from "./icons/check.svg";
import help from "./icons/help.svg";
import info from "./icons/info.svg";
import loader from "./icons/loader.svg";
import minus from "./icons/minus.svg";
import shield from "./icons/shield.svg";
import undo from "./icons/undo.svg";
import x from "./icons/x.svg";
import { sharedPrefix } from "@/lib/versions";

/** A static icon at its own size. */
export function Icon({ icon, className = "" }: { icon: { src: string; width: number; height: number }; className?: string }) {
  return <img src={icon.src} width={icon.width} height={icon.height} alt="" className={`shrink-0 ${className}`} />;
}

const STATES = {
  failed: ["text-danger", x],
  reverted: ["text-danger", undo],
  breaking: ["text-review", alert],
  unknown: ["text-muted", help],
  neutral: ["text-muted", minus],
  info: ["text-muted", info],
  progress: ["text-progress", loader],
  ready: ["text-ready", check],
  security: ["text-security", shield],
} as const;

export type Tone = keyof typeof STATES;

/** A state, as its icon and word. */
export function State({ tone, children }: { tone: Tone; children: ReactNode }) {
  const [color, icon] = STATES[tone];
  return (
    <span data-testid="badge" className={`inline-flex w-fit items-center gap-1.5 text-[13px] leading-[18px] font-medium whitespace-nowrap ${color}`}>
      {/* 8 steps, one per ray of the loader */}
      <Icon icon={icon} className={tone === "progress" ? "motion-safe:animate-[spin_800ms_steps(8)_infinite]" : ""} />
      {children}
    </span>
  );
}

/** `from → to`, with the part the two share left muted. */
export function Version({ from, to, className = "" }: { from: string; to: string; className?: string }) {
  const same = sharedPrefix(from, to);
  return (
    <span className={`flex flex-wrap items-center gap-2 font-mono text-[13px] leading-[18px] tracking-[-0.01em] [overflow-wrap:anywhere] ${className}`}>
      <span className="text-muted">{from}</span>
      <Icon icon={arrow} />
      <span className="font-medium">{same && <span className="text-muted">{same}</span>}{to.slice(same.length)}</span>
    </span>
  );
}

export type Variant = "primary" | "secondary" | "warning";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white",
  secondary: "border border-line bg-surface text-ink",
  warning: "bg-review text-white",
};

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`inline-flex h-11 lg:h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[30px] leading-9 font-semibold tracking-[-0.02em]">{title}</h1>
        {subtitle && <p className="text-[15px] leading-[22px] text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

/** A titled list on the page ground. */
export function Group({ title, note, action, testId, children }: { title: string; note?: ReactNode; action?: ReactNode; testId?: string; children: ReactNode }) {
  return (
    <section data-testid={testId} className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center gap-x-2 gap-y-3">
        <h2 className="text-[15px] leading-5 font-semibold">{title}</h2>
        {note !== undefined && <span className="text-[13px] leading-[18px] text-muted">{note}</span>}
        {action && <div className="flex w-full flex-wrap items-center gap-2 *:max-md:grow md:ml-auto md:w-auto">{action}</div>}
      </div>
      <div className="flex flex-col rounded-xl bg-surface">{children}</div>
    </section>
  );
}
