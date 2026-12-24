/** @jest-environment node */
/**
 * The token tables in harness/docs/DESIGN-TOKENS.md are generated from the token
 * files by harness/gen/generate-design-tokens-doc.js (UX review V-27); this guards
 * that the region is current and lists every token the files define.
 */
import * as fs from "fs";
import * as path from "path";
import { spawnSync } from "child_process";

const ROOT = path.resolve(__dirname, "../..");
const SCRIPT = path.join(ROOT, "harness/gen/generate-design-tokens-doc.js");
const SHARED = path.join(ROOT, "src/webview/shared");
const TOKEN_FILES = [
  "tokens/primitives.css",
  "tokens/scales.css",
  "tokens/semantic.css",
  "tokens/components.css",
  "themes/flow-light.css",
  "themes/flow-dark.css",
  "themes/code.css",
  "themes/graph.css",
];

const region = () => {
  const doc = fs.readFileSync(
    path.join(ROOT, "harness/docs/DESIGN-TOKENS.md"),
    "utf8",
  );
  const start = doc.indexOf("<!-- BEGIN GENERATED: design-tokens");
  const end = doc.indexOf("<!-- END GENERATED: design-tokens -->");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return doc.slice(start, end);
};

describe("generated design-token tables", () => {
  it("are up to date (generate:design-tokens --check)", () => {
    const r = spawnSync(process.execPath, [SCRIPT, "--check"], {
      encoding: "utf8",
    });
    expect(r.stdout + r.stderr).toContain("up to date");
    expect(r.status).toBe(0);
  });

  it("list every token the token files define", () => {
    const text = region();
    const missing: string[] = [];
    for (const file of TOKEN_FILES) {
      const css = fs
        .readFileSync(path.join(SHARED, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/(--[\w-]+)\s*:/g)) {
        const ramp = /^--([a-z]+)-\d+$/.exec(m[1]);
        const shown =
          ramp && file === "tokens/primitives.css"
            ? `\`--${ramp[1]}-*\``
            : `\`${m[1]}\``;
        if (!text.includes(shown)) missing.push(`${m[1]} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("list the cascade layers in their declared order", () => {
    const layers = fs.readFileSync(path.join(SHARED, "layers.css"), "utf8");
    const order = /@layer\s+([\w\s,-]+);/
      .exec(layers.replace(/\/\*[\s\S]*?\*\//g, ""))![1]
      .split(",")
      .map((s) => s.trim());
    const text = region();
    const positions = order.map((name) => text.indexOf(`| \`${name}\` |`));
    expect(positions.every((p) => p > -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});
