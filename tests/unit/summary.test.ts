import { describe, expect, test } from "vitest";
import { summaryTokenMatches } from "@/server/summary";

describe("summary token", () => {
  test("C55 empty summary token never matches", () => {
    expect(summaryTokenMatches("", undefined)).toBe(false);
    expect(summaryTokenMatches("", "")).toBe(false);
    expect(summaryTokenMatches(null, "")).toBe(false);
    expect(summaryTokenMatches("anything", undefined)).toBe(false);
    expect(summaryTokenMatches("abc", "abcd")).toBe(false);
    expect(summaryTokenMatches("abcd", "abcd")).toBe(true);
  });
});
