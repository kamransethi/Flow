/**
 * Structure of the Flow token layers (ADR 0004): the entry imports every
 * layer, nothing is scoped to `body`, derived layers re-declare on every theme
 * element, and the dark theme only overrides what light defines.
 */
import * as fs from "fs";
import * as path from "path";

const SHARED = path.resolve(__dirname, "../../webview/shared");
const read = (rel: string) =>
  fs
    .readFileSync(path.join(SHARED, rel), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");

const PRESET_LAYERS = [
  "themes/theme-cupertino-crisp.css",
  "themes/theme-executive-navy.css",
  "themes/theme-warm-editorial.css",
  "themes/theme-obsidian-craft.css",
  "themes/theme-nordic-paper.css",
  "themes/theme-fintech-slate.css",
  "themes/theme-monochrome-void.css",
  "themes/theme-emerald-strategy.css",
  "themes/theme-rose-lumiere.css",
  "themes/theme-lavender-atelier.css",
];

const LAYERS = [
  "tokens/primitives.css",
  "themes/flow-light.css",
  "themes/flow-dark.css",
  ...PRESET_LAYERS,
  "themes/vscode.css",
  "themes/mermaid-presets.css",
  "tokens/scales.css",
  "tokens/semantic.css",
  "tokens/components.css",
];

const declared = (css: string) =>
  new Set([...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]));

/** Selector lists (text before each `{`) of a stylesheet, without at-rules. */
const selectors = (css: string) =>
  [...css.matchAll(/([^{}]+)\{/g)]
    .map((m) => m[1].trim())
    .filter((sel) => !sel.startsWith("@"));

describe("Flow token layers", () => {
  it("imports every layer from the tokens.css entry, themes light then dark", () => {
    const entry = read("tokens.css");
    const imports = [...entry.matchAll(/@import\s+"\.\/([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(imports).toEqual(LAYERS);
  });

  it.each(LAYERS)("%s puts every rule in the tokens cascade layer", (file) => {
    expect(read(file).trim()).toMatch(/^@layer tokens \{[\s\S]*\}$/);
  });

  it.each(LAYERS)("%s never scopes tokens to body", (file) => {
    for (const sel of selectors(read(file))) {
      expect(sel).not.toMatch(/(^|[\s,])body\b/);
    }
  });

  it("declares color-scheme in both themes", () => {
    expect(read("themes/flow-light.css")).toMatch(/color-scheme:\s*light/);
    expect(read("themes/flow-dark.css")).toMatch(/color-scheme:\s*dark/);
  });

  it("scopes themes to :root/[data-theme=light] and [data-theme=dark]", () => {
    expect(selectors(read("themes/flow-light.css"))).toEqual([
      ':root,\n[data-theme="light"]',
    ]);
    expect(selectors(read("themes/flow-dark.css"))).toEqual([
      '[data-theme="dark"]',
    ]);
  });

  it("re-declares var()-valued layers on every theme element", () => {
    for (const file of ["tokens/components.css"]) {
      expect(selectors(read(file))).toEqual([
        ':root,\n[data-theme="light"],\n[data-theme="dark"]',
      ]);
    }
    // semantic.css holds only theme-independent literals since the legacy
    // aliases were retired (UX review Phase 7), so a bare :root is safe.
    const semantic = read("tokens/semantic.css");
    expect(selectors(semantic)).toEqual([":root"]);
    expect(semantic).not.toMatch(/var\(--/);
  });

  it("dark theme only overrides tokens the light theme defines", () => {
    const light = declared(read("themes/flow-light.css"));
    const extra = [...declared(read("themes/flow-dark.css"))].filter(
      (n) => !light.has(n),
    );
    expect(extra).toEqual([]);
  });

  it("derives dark status tints with color-mix instead of reusing light pastels", () => {
    const dark = read("themes/flow-dark.css");
    for (const c of ["green", "blue", "yellow", "red", "purple"]) {
      expect(dark).toMatch(new RegExp(`--accent-${c}-light:\\s*color-mix\\(`));
    }
  });

  it("scopes every preset override to data-theme plus data-theme-preset", () => {
    for (const file of PRESET_LAYERS) {
      const css = read(file);
      const id = /themes\/theme-([a-z-]+)\.css$/.exec(file)?.[1];
      expect(selectors(css)).toEqual([
        `[data-theme="light"][data-theme-preset="${id}"]`,
        `[data-theme="dark"][data-theme-preset="${id}"]`,
      ]);
      const baseTokens = new Set([
        ...declared(read("themes/flow-light.css")),
        ...declared(read("themes/flow-dark.css")),
        ...declared(read("themes/code.css")),
      ]);
      const extra = [...declared(css)].filter((name) => !baseTokens.has(name));
      expect(extra).toEqual([]);
      const lightStart = css.indexOf('[data-theme="light"]');
      const darkStart = css.indexOf('[data-theme="dark"]');
      expect(declared(css.slice(lightStart, darkStart))).toEqual(
        declared(css.slice(darkStart)),
      );
    }
  });

  it("declares no property in more than one layer except theme overrides", () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const file of LAYERS.filter(
      (f) =>
        f !== "themes/flow-dark.css" &&
        f !== "themes/vscode.css" &&
        !f.startsWith("themes/theme-"),
    )) {
      for (const name of declared(read(file))) {
        const prev = seen.get(name);
        if (prev) dupes.push(`${name} (${prev}, ${file})`);
        seen.set(name, file);
      }
    }
    expect(dupes).toEqual([]);
  });
});
