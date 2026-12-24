import * as fs from "fs";
import * as path from "path";

const css = fs.readFileSync(
  path.resolve(__dirname, "../../webview/shared/themes/code.css"),
  "utf8",
);

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--code-[a-z-]+):\s*(#[0-9a-f]{6})/g)) {
    out[m[1]] = m[2];
  }
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe.each([
  ["light", ':root,\n[data-theme="light"]'],
  ["dark", '[data-theme="dark"]'],
])("code palette (%s)", (_name, selector) => {
  const palette = block(selector);

  it("has body text contrast of at least 4.5:1", () => {
    expect(
      contrast(palette["--code-fg"], palette["--code-bg"]),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    "--code-keyword",
    "--code-string",
    "--code-number",
    "--code-function",
    "--code-symbol",
    "--code-tag",
    "--code-comment",
  ])("%s is readable on the code background", (token) => {
    expect(
      contrast(palette[token], palette["--code-bg"]),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

/** Hue (0-360) of a #rrggbb colour. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  );
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const hueGap = (a: string, b: string): number => {
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
};

// Spec 144 AC 9: one palette family across light and dark. The same token
// keeps its hue; only the lightness shade changes between themes.
describe("code palette family (light vs dark)", () => {
  const light = block(':root,\n[data-theme="light"]');
  const dark = block('[data-theme="dark"]');

  it.each([
    "--code-keyword",
    "--code-string",
    "--code-number",
    "--code-function",
    "--code-comment",
  ])("%s keeps its hue between light and dark (within 20 degrees)", (token) => {
    expect(hueGap(light[token], dark[token])).toBeLessThanOrEqual(20);
  });

  it("the dark palette is not the light one copied (lightness differs)", () => {
    for (const token of ["--code-keyword", "--code-string", "--code-number"]) {
      expect(dark[token].toLowerCase()).not.toBe(light[token].toLowerCase());
    }
  });

  it("the light palette keeps the GitHub family", () => {
    expect(light["--code-keyword"].toLowerCase()).toBe("#cf222e");
    expect(light["--code-bg"].toLowerCase()).toBe("#f6f8fa");
  });
});
