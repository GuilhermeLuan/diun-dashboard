import { timingSafeEqual } from "node:crypto";

/** An unset or empty SUMMARY_TOKEN never matches (AC 55). */
export function summaryTokenMatches(given: string | null, expected = process.env.SUMMARY_TOKEN): boolean {
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
