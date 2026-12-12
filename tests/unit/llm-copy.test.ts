import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

describe("model copy", () => {
  test("LLM-18 says 'O modelo' where the page title and the update dialog used to say 'O DeepSeek'", () => {
    const title = readFileSync("src/components/page-title.tsx", "utf8");
    const row = readFileSync("src/components/service-row.tsx", "utf8");
    expect(title).toContain("O modelo lê as release notes");
    expect(row).toContain("O modelo encontrou uma breaking change");
    expect(row).toContain("O modelo não conseguiu dizer");
    expect(title + row).not.toContain("O DeepSeek");
  });
});
