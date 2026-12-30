export const MAX_RECIPIENTS = 20;

/** Trim only: addresses are stored and shown the way the user typed them. */
export const normalizeEmail = (value: string): string => value.trim();

const CONTROL = /[\s\p{Cc}]/u;

/** A plain address check: one @, a local part up to 64, a dotted domain with valid labels, no whitespace or header-breaking characters. */
export function isValidEmail(raw: string): boolean {
  const value = raw.trim();
  if (value.length < 3 || value.length > 254) return false;
  if (CONTROL.test(value)) return false;
  const at = value.indexOf("@");
  if (at <= 0 || at !== value.lastIndexOf("@")) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64 || domain.length > 253) return false;
  if (/[<>(),;:"\\[\]]/.test(value)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (!domain.includes(".") || domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) return false;
  return domain.split(".").every((label) => label.length > 0 && label.length <= 63 && /^[A-Za-z0-9-]+$/.test(label) && !label.startsWith("-") && !label.endsWith("-"));
}
