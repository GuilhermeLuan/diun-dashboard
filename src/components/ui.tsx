import type { ButtonHTMLAttributes } from "react";

export type Tone = "safe" | "breaking" | "unknown" | "info" | "danger" | "security";
const TONES: Record<Tone, string> = {
  safe: "bg-safe-bg text-safe",
  breaking: "bg-breaking-bg text-breaking",
  unknown: "bg-unknown-bg text-unknown",
  info: "bg-info-bg text-info",
  danger: "bg-danger-bg text-danger",
  security: "bg-security-bg text-security",
};
const DOTS: Record<Tone, string> = { safe: "bg-safe", breaking: "bg-breaking", unknown: "bg-unknown", info: "bg-info", danger: "bg-danger", security: "bg-security" };

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span data-testid="badge" className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-[3px] text-xs font-medium ${TONES[tone]}`}>
      {tone === "security" ? <Shield /> : <span className={`size-1.5 rounded-full ${DOTS[tone]}`} />}
      {children}
    </span>
  );
}

function Shield() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export type Variant = "primary" | "secondary" | "warning" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-white",
  secondary: "bg-surface text-ink border border-line",
  warning: "bg-breaking text-white",
  ghost: "text-muted",
};

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium whitespace-nowrap disabled:cursor-not-allowed ${variant !== "ghost" ? "disabled:opacity-50" : ""} ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" stroke="#2F6FEB" strokeWidth="2" strokeLinejoin="round" />
      <path d="m3 8 9 5 9-5M12 13v8" stroke="#2F6FEB" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

export function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <path d="M5 12h14M13 6l6 6-6 6" stroke="#9A9EA6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
