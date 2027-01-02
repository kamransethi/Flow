/**
 * Asserts documentExport.ts's long-running feedback goes through the shared
 * operation helper (status bar + Flow log + Open Output) and warnings/errors
 * still log through src/core/logger.ts rather than console.*.
 */
import * as fs from "fs";
import * as path from "path";

const source = fs.readFileSync(
  path.resolve(__dirname, "../../features/documentExport.ts"),
  "utf-8",
);

describe("documentExport.ts logging", () => {
  it("runs the export through startLongRunningOperation", () => {
    expect(source).toContain("startLongRunningOperation({");
    expect(source).toContain(
      "statusMessage: `Exporting to ${format.toUpperCase()}...`",
    );
    expect(source).toContain('operation.failure(error, "Export failed")');
    expect(source).toContain("operation.report(");
  });

  it("logs warnings through the shared logger and has no console usage", () => {
    expect(source).toMatch(
      /import\s*{\s*logWarn\s*}\s*from\s*"\.\.\/core\/logger"/,
    );
    expect(source).not.toContain("console.warn");
    expect(source).not.toContain("console.error");
    const occurrences = source.split("logWarn(").length - 1;
    expect(occurrences).toBeGreaterThanOrEqual(4);
    expect(source).toContain("Dynamic server-side ${row.label} render failed");
  });
});
