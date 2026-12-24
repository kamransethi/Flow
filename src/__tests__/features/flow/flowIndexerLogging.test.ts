/**
 * Asserts flowIndexer.ts's/flowInit.ts's failure-path logging goes through
 * the shared logger rather than console.warn/console.error. Source-text
 * assertions, not runtime invocation: neither file has an existing test
 * importing it directly, and both manage module-level `_state` with real
 * file I/O and database side effects that a logging-only cleanup should
 * not become the first test to exercise.
 */
import * as fs from "fs";
import * as path from "path";

const indexerSource = fs.readFileSync(
  path.resolve(__dirname, "../../../features/flow/flowIndexer.ts"),
  "utf-8",
);
const initSource = fs.readFileSync(
  path.resolve(__dirname, "../../../features/flow/flowInit.ts"),
  "utf-8",
);

describe("flowIndexer.ts logging", () => {
  it("no longer uses console.warn/console.error", () => {
    expect(indexerSource).not.toContain("console.warn");
    expect(indexerSource).not.toContain("console.error");
  });

  it("imports logWarn/logError/logInfo from the shared logger", () => {
    expect(indexerSource).toMatch(
      /import\s*{\s*logWarn,\s*logError,\s*logInfo\s*}\s*from\s*"\.\.\/\.\.\/core\/logger"/,
    );
  });

  it("the batch-ignore-check fallback still logs at warn level, scoped to [Flow][Graph]", () => {
    const matchIndex = indexerSource.indexOf("Batch ignore check failed");
    const section = indexerSource.slice(
      Math.max(0, matchIndex - 100),
      matchIndex + 100,
    );
    expect(section).toContain("logWarn(");
    expect(section).toContain('"[Flow][Graph]"');
  });
});

describe("flowInit.ts logging", () => {
  it("no longer uses console.warn/console.error", () => {
    expect(initSource).not.toContain("console.warn");
    expect(initSource).not.toContain("console.error");
  });

  it("imports logError/logInfo from the shared logger", () => {
    expect(initSource).toMatch(
      /import\s*{\s*logError,\s*logInfo\s*}\s*from\s*"\.\.\/\.\.\/core\/logger"/,
    );
  });
});
