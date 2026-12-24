/** @jest-environment node */
/**
 * Guards runtime assets that esbuild emits into dist/ with hashed names
 * against being stripped from the VSIX by .vscodeignore. A missing bpmn icon
 * font renders every bpmn-js palette/context-pad entry as an empty box.
 */
import * as fs from "fs";
import * as path from "path";

const VSCODEIGNORE = path.resolve(__dirname, "../../../.vscodeignore");

function globToRegExp(glob: string): RegExp {
  const pattern = glob
    .replace(/^\//, "")
    .replace(/\/$/, "/**")
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "<GLOBSTAR>")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/<GLOBSTAR>/g, ".*");
  return new RegExp(`^${pattern}$`);
}

function isExcluded(file: string): boolean {
  const lines = fs
    .readFileSync(VSCODEIGNORE, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  let excluded = false;
  for (const line of lines) {
    const negated = line.startsWith("!");
    const glob = negated ? line.slice(1) : line;
    if (globToRegExp(glob).test(file)) excluded = !negated;
  }
  return excluded;
}

describe(".vscodeignore keeps webview runtime assets", () => {
  it.each([
    "dist/bpmn-panel.js",
    "dist/bpmn-panel.css",
    "dist/bpmn-S5N27GWR.woff2",
    "dist/dmn-JFO7FDZ2.woff2",
    "dist/office-panel.js",
    "dist/office-panel.css",
    "dist/ooxml/docx_parser_bg.wasm",
    "dist/ooxml/pptx_parser_bg.wasm",
  ])("packages %s", (file) => {
    expect(isExcluded(file)).toBe(false);
  });

  it("still excludes legacy bpmn and dmn font formats Chromium never loads", () => {
    for (const ext of ["eot", "woff", "ttf", "svg"]) {
      expect(isExcluded(`dist/bpmn-S5N27GWR.${ext}`)).toBe(true);
      expect(isExcluded(`dist/dmn-JFO7FDZ2.${ext}`)).toBe(true);
    }
  });
});
