import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import {
  FLOW_THEME_PICKER_OPTIONS,
  FLOW_THEME_PRESETS,
  FLOW_THEME_PRESET_IDS,
  isFlowThemePreset,
  toFlowThemePreset,
} from "../../shared/flowThemePresets";
import { SETTINGS_REGISTRY } from "../../config/settingsRegistry";
import { editorPage } from "../../webview/settings/pages/editorPage";

const ROOT = path.resolve(__dirname, "../../..");
const SHARED = path.join(ROOT, "src/webview/shared");
const THEMES_DIR = path.join(SHARED, "themes");

type Color = [number, number, number, number];

function blockTokens(css: string, selector: RegExp): Record<string, string> {
  const m = css
    .replace(/\r\n/g, "\n")
    .match(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`Missing CSS block ${selector}`);
  const out: Record<string, string> = {};
  for (const decl of m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    out[decl[1]] = decl[2].trim();
  }
  return out;
}

function loadTokens(rel: string, selector: RegExp): Record<string, string> {
  return blockTokens(fs.readFileSync(path.join(SHARED, rel), "utf8"), selector);
}

const LIGHT_SELECTOR = /:root,\n\[data-theme="light"\]/;
const DARK_SELECTOR = /\[data-theme="dark"\]/;
const PRIMITIVES = loadTokens("tokens/primitives.css", /:root/);
const CODE_LIGHT = loadTokens("themes/code.css", LIGHT_SELECTOR);
const CODE_DARK = loadTokens("themes/code.css", DARK_SELECTOR);
const FLOW_LIGHT = loadTokens("themes/flow-light.css", LIGHT_SELECTOR);
const FLOW_DARK = loadTokens("themes/flow-dark.css", DARK_SELECTOR);

function baseTokens(mode: "light" | "dark"): Record<string, string> {
  return mode === "light"
    ? { ...PRIMITIVES, ...CODE_LIGHT, ...FLOW_LIGHT }
    : {
        ...PRIMITIVES,
        ...CODE_LIGHT,
        ...FLOW_LIGHT,
        ...CODE_DARK,
        ...FLOW_DARK,
      };
}

function tokensFor(id: string, mode: "light" | "dark"): Record<string, string> {
  const css = fs.readFileSync(path.join(THEMES_DIR, `theme-${id}.css`), "utf8");
  return blockTokens(
    css,
    new RegExp(`\\[data-theme="${mode}"\\]\\[data-theme-preset="${id}"\\]`),
  );
}

function parseColor(
  value: string | undefined,
  vars: Record<string, string>,
  depth = 0,
): Color | null {
  if (!value || depth > 8) return null;
  const v = value.trim();
  if (v.startsWith("#")) {
    const raw = v.slice(1);
    const hex =
      raw.length === 3
        ? raw
            .split("")
            .map((c) => c + c)
            .join("")
        : raw;
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      1,
    ];
  }
  if (v.startsWith("rgb")) {
    const parts = v
      .slice(v.indexOf("(") + 1, -1)
      .split(/[,\s]+/)
      .map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  }
  if (v.startsWith("var(")) {
    const inner = v.slice(4, -1);
    const comma = inner.indexOf(",");
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    return parseColor(
      vars[name] ?? (comma < 0 ? undefined : inner.slice(comma + 1)),
      vars,
      depth + 1,
    );
  }
  return null;
}

function composite(fg: Color, bg: Color): Color {
  const a = fg[3] ?? 1;
  return [
    fg[0] * a + bg[0] * (1 - a),
    fg[1] * a + bg[1] * (1 - a),
    fg[2] * a + bg[2] * (1 - a),
    1,
  ];
}

function luminance(c: Color): number {
  const [r, g, b] = c.slice(0, 3).map((x) => {
    const channel = x / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg: Color, bg: Color): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

function colorOf(tokens: Record<string, string>, name: string): Color {
  const value = parseColor(tokens[name], tokens);
  if (!value) throw new Error(`Cannot resolve ${name}: ${tokens[name]}`);
  return value;
}

function surfaceOf(tokens: Record<string, string>, name: string): Color {
  const bg = colorOf(tokens, "--color-bg");
  const value = colorOf(tokens, name);
  return value[3] < 1 ? composite(value, bg) : value;
}

function expectContrast(
  tokens: Record<string, string>,
  label: string,
  fgName: string,
  bgName: string,
  minimum = 4.5,
): void {
  const bg = surfaceOf(tokens, bgName);
  const fg = colorOf(tokens, fgName);
  const ratio = contrast(fg[3] < 1 ? composite(fg, bg) : fg, bg);
  if (ratio < minimum) {
    throw new Error(
      `${label}: ${fgName} on ${bgName} is ${ratio.toFixed(2)}:1, needs ${minimum}:1`,
    );
  }
}

const TEXT_TOKENS = [
  "--color-fg",
  "--color-fg-muted",
  "--color-fg-subtle",
  "--color-fg-link",
  "--color-accent-text",
  "--color-accent-text-hover",
];
const SURFACES = [
  "--color-bg",
  "--color-bg-sidebar",
  "--color-bg-raised",
  "--color-selected",
  "--color-accent-subtle",
  "--color-hover",
  "--color-bg-button",
  "--color-bg-controls",
];
const PLACEHOLDER_SURFACES = [
  "--color-bg",
  "--color-bg-input",
  "--color-bg-sidebar",
  "--color-bg-raised",
  "--color-bg-controls",
  ...SURFACES,
];
const CODE_TOKENS = [
  "--code-fg",
  "--code-keyword",
  "--code-string",
  "--code-number",
  "--code-function",
  "--code-symbol",
  "--code-tag",
  "--code-comment",
];

function expectContrastContract(
  tokens: Record<string, string>,
  label: string,
): void {
  for (const fg of TEXT_TOKENS) {
    for (const bg of SURFACES) {
      expectContrast(tokens, label, fg, bg);
    }
  }
  for (const bg of PLACEHOLDER_SURFACES) {
    expectContrast(tokens, label, "--color-fg-placeholder", bg);
  }
  expectContrast(tokens, label, "--color-fg-on-accent", "--color-accent-solid");
  expectContrast(
    tokens,
    label,
    "--color-fg-on-accent",
    "--color-accent-solid-hover",
  );
  expectContrast(tokens, label, "--color-accent-solid", "--color-bg", 3);
  for (const bg of [
    "--color-bg",
    "--color-bg-sidebar",
    "--color-bg-raised",
    "--color-bg-input",
    "--color-bg-controls",
  ]) {
    expectContrast(tokens, label, "--color-focus", bg, 3);
  }
  for (const bg of ["--color-bg", "--color-bg-sidebar", "--color-bg-raised"]) {
    expectContrast(
      tokens,
      label,
      "--color-fg-on-accent",
      "--color-switch-track-off",
      3,
    );
    expectContrast(tokens, label, "--color-switch-track-off", bg, 3);
  }
  expectContrast(tokens, label, "--color-fg-on-danger", "--color-danger-solid");
  for (const status of ["danger", "success", "warning"]) {
    for (const bg of [...SURFACES, "--color-danger-subtle"]) {
      expectContrast(tokens, label, `--color-${status}`, bg);
    }
  }
  for (const code of CODE_TOKENS) {
    expectContrast(tokens, label, code, "--code-bg");
  }
}

describe("curated Flow theme presets", () => {
  it("lists the original flow preset plus the ten curated themes", () => {
    expect(FLOW_THEME_PRESET_IDS).toEqual([
      "flow",
      "cupertino-crisp",
      "executive-navy",
      "warm-editorial",
      "obsidian-craft",
      "nordic-paper",
      "fintech-slate",
      "monochrome-void",
      "emerald-strategy",
      "rose-lumiere",
      "lavender-atelier",
    ]);
    expect(FLOW_THEME_PRESETS).toHaveLength(10);
    expect(FLOW_THEME_PRESETS.map((preset) => preset.name)).toEqual([
      "Cupertino Crisp",
      "Executive Navy",
      "Warm Editorial",
      "Obsidian Craft",
      "Nordic Paper",
      "Fintech Slate",
      "Monochrome Void",
      "Emerald Strategy",
      "Rosé Lumière",
      "Lavender Atelier",
    ]);
    expect(isFlowThemePreset("flow")).toBe(true);
    expect(isFlowThemePreset("warm-editorial")).toBe(true);
    expect(isFlowThemePreset("rose-lumiere")).toBe(true);
    expect(isFlowThemePreset("lavender-atelier")).toBe(true);
    expect(isFlowThemePreset("sepia")).toBe(false);
    expect(toFlowThemePreset('x" onload="y')).toBe("flow");
  });

  it("offers Flow plus every curated theme in the visual picker, with preview swatches", () => {
    expect(FLOW_THEME_PICKER_OPTIONS.map((option) => option.id)).toEqual([
      ...FLOW_THEME_PRESET_IDS,
    ]);
    expect(FLOW_THEME_PICKER_OPTIONS.map((option) => option.name)).toEqual([
      "Flow",
      ...FLOW_THEME_PRESETS.map((preset) => preset.name),
    ]);
    for (const option of FLOW_THEME_PICKER_OPTIONS) {
      for (const mode of ["light", "dark"] as const) {
        expect(option[mode]).toMatchObject({
          bg: expect.stringMatching(/^#[0-9A-F]{6}$/i),
          surface: expect.stringMatching(/^#[0-9A-F]{6}$/i),
          border: expect.stringMatching(/^#[0-9A-F]{6}$/i),
          text: expect.stringMatching(/^#[0-9A-F]{6}$/i),
          accent: expect.stringMatching(/^#[0-9A-F]{6}$/i),
        });
      }
    }
  });

  it("matches the settings registry enum, order and default", () => {
    const entry = SETTINGS_REGISTRY.find((e) => e.key === "themePreset");
    expect(entry).toMatchObject({
      configField: "themePreset",
      type: "string",
      default: "flow",
      enum: [...FLOW_THEME_PRESET_IDS],
      uiVisible: true,
    });
    expect(entry?.enumDescriptions).toHaveLength(FLOW_THEME_PRESET_IDS.length);
  });

  it("exposes every preset in the Editor Appearance picker, with Flow first", () => {
    const appearance = editorPage.groups.find(
      (group) => group.title === "Appearance",
    );
    const themeRow = appearance?.items.find(
      (item) => item.key === "themePreset",
    );
    const modeRow = appearance?.items.find((item) => item.key === "theme");
    expect(themeRow?.options?.map((option) => option.value)).toEqual([
      ...FLOW_THEME_PRESET_IDS,
    ]);
    expect(themeRow?.options?.[0]).toEqual({ value: "flow", label: "Flow" });
    expect(themeRow?.options?.map((option) => option.label)).toEqual([
      "Flow",
      ...FLOW_THEME_PRESETS.map((preset) => preset.name),
    ]);
    const themeEntry = SETTINGS_REGISTRY.find((e) => e.key === "theme");
    expect(themeEntry).toMatchObject({
      configField: "theme",
      default: "light",
      enum: ["light", "evening", "dark"],
    });
    expect(themeEntry?.enumDescriptions).toHaveLength(3);
    expect(modeRow?.label).toBe("Mode");
    expect(modeRow?.options).toEqual([
      { value: "light", label: "Daylight" },
      { value: "evening", label: "Evening" },
      { value: "dark", label: "Night" },
    ]);
  });

  it("keeps the generated CSS in sync with the catalog", () => {
    expect(() =>
      execFileSync(
        process.execPath,
        [path.join(ROOT, "scripts/generate-theme-presets.js"), "--check"],
        { stdio: "pipe" },
      ),
    ).not.toThrow();
  });

  it.each(["light", "dark"] as const)(
    "Flow %s keeps its text, controls, and statuses legible",
    (mode) => {
      const tokens = baseTokens(mode);
      expectContrastContract(tokens, `Flow ${mode}`);
      expect(tokens["--color-fg-on-accent"]).toBe("var(--neutral-0)");
    },
  );

  it.each(FLOW_THEME_PRESETS.map((preset) => preset.id))(
    "%s keeps every text, control, status, and syntax pair legible in both modes",
    (id) => {
      for (const mode of ["light", "dark"] as const) {
        const tokens = { ...baseTokens(mode), ...tokensFor(id, mode) };
        expect(tokens["--color-fg-on-accent"]).toBe("#FFFFFF");
        expect(tokens["--color-accent-solid"]).toMatch(/^#[0-9a-f]{6}$/i);
        expectContrastContract(tokens, `${id} ${mode}`);
      }
    },
  );
});
