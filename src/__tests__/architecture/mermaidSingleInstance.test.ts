/**
 * One Mermaid in the editor webview.
 *
 * scripts/build-webview.js redirects `import mermaid from "mermaid"` to the
 * global copy (dist/mermaid.min.js) only for src/webview/extensions/mermaid.ts.
 * Any other runtime import bundles a second Mermaid: configuring that copy
 * leaves the rendering one on Mermaid's defaults (the 2026-11 bug where every
 * diagram rendered light, white nodes and black arrows, in Flow dark).
 * Type-only imports are erased and allowed.
 */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.join(__dirname, "../../..");
const WEBVIEW = path.join(ROOT, "src/webview");
const SHIMMED = "src/webview/extensions/mermaid.ts";

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const RUNTIME_IMPORT =
  /(?:^\s*import\s+(?!type\b)[^;]*?\bfrom\s*["']mermaid["'])|(?:\bimport\(\s*["']mermaid["']\s*\))|(?:\brequire\(\s*["']mermaid["']\s*\))/m;

describe("Mermaid single instance", () => {
  it("only the shimmed module imports the mermaid runtime", () => {
    const importers = sourceFiles(WEBVIEW)
      .filter((file) => RUNTIME_IMPORT.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.relative(ROOT, file).split(path.sep).join("/"));
    expect(importers).toEqual([SHIMMED]);
  });

  it("the build shim targets that module", () => {
    const build = fs.readFileSync(
      path.join(ROOT, "scripts/build-webview.js"),
      "utf8",
    );
    expect(build).toContain(`.endsWith('${SHIMMED}')`);
  });
});
