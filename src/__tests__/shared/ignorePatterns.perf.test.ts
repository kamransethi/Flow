import { describe, expect, it } from "@jest/globals";
import { createIgnoreMatcher } from "../../shared/ignorePatterns";

const DEFAULT_LIST = [
  "docs/site/",
  ".vitepress/",
  "node_modules/",
  "dist/",
  "out/",
  "build/",
  ".opencode/",
  ".github/",
  "vendor/",
].join("\n");

const paths = Array.from(
  { length: 5000 },
  (_, i) => `area${i % 50}/section${i % 20}/note-${i}.md`,
);

describe("ignore matcher at workspace scale (SC-007)", () => {
  it("matches 5,000 paths against the default list in well under a second", () => {
    const match = createIgnoreMatcher(DEFAULT_LIST, { caseInsensitive: false });
    const start = performance.now();
    let ignored = 0;
    for (const p of paths) if (match(p).ignored) ignored++;
    const elapsed = performance.now() - start;
    expect(ignored).toBe(0);
    expect(elapsed).toBeLessThan(500);
  });

  it("handles a catch-all pattern without slowing down", () => {
    const match = createIgnoreMatcher("**/*\n!keep/", {
      caseInsensitive: false,
    });
    const start = performance.now();
    let ignored = 0;
    for (const p of paths) if (match(p).ignored) ignored++;
    const elapsed = performance.now() - start;
    expect(ignored).toBe(5000);
    expect(elapsed).toBeLessThan(500);
  });
});
