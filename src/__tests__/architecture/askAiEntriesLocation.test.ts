/** @jest-environment node */
/**
 * Spec 145 AC 14 (spec 124 FR-044): the shared Ask AI entry builder lives in
 * src/webview/core/, nothing still points at the old webview/toolbar path, and
 * the image context menu builds its Ask AI entries through the shared builder.
 */
import * as fs from "fs";
import * as path from "path";

const SRC = path.resolve(__dirname, "../..");

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(e.name)) out.push(full);
  }
  return out;
}

describe("askAiEntries location", () => {
  it("lives in src/webview/core and not in src/webview/toolbar", () => {
    expect(fs.existsSync(path.join(SRC, "webview/core/askAiEntries.ts"))).toBe(
      true,
    );
    expect(
      fs.existsSync(path.join(SRC, "webview/toolbar/askAiEntries.ts")),
    ).toBe(false);
  });

  it("is not imported from the old toolbar path anywhere", () => {
    const offenders = sourceFiles(SRC)
      .filter((f) => !f.endsWith("askAiEntriesLocation.test.ts"))
      .filter((f) => /toolbar\/askAiEntries/.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it("is imported by the image context menu", () => {
    const menu = fs.readFileSync(
      path.join(SRC, "webview/features/image/contextMenu.ts"),
      "utf8",
    );
    expect(menu).toMatch(/from\s+["']\.\.\/\.\.\/core\/askAiEntries["']/);
  });
});
