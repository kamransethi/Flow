/** @jest-environment jsdom */
/**
 * Icon sizes are honoured (spec 127 leftover L2, ADR 0004): `Icon` and
 * `createIcon` render the size each call site asks for — 12/14/16/20 through
 * `--icon-size-xs|sm|md|lg` — for codicons (font-size) and gap-icon SVGs
 * (width/height) alike, and no call site asks for any other size.
 */
import * as fs from "fs";
import * as path from "path";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { Icon } from "../../../webview/components/Icon";
import { createIcon } from "../../../webview/core/uiDomButtons";
import {
  iconModel,
  iconSizeForControl,
  type IconSize,
} from "../../../webview/core/uiButtonModel";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SIZES: readonly IconSize[] = [12, 14, 16, 20];
const TOKEN: Record<IconSize, string> = {
  12: "--icon-size-xs",
  14: "--icon-size-sm",
  16: "--icon-size-md",
  20: "--icon-size-lg",
};
const WEBVIEW = path.resolve(__dirname, "../../../webview");
const BUTTON_CSS = path.join(WEBVIEW, "shared/ui/button.css");
const SCALES_CSS = path.join(WEBVIEW, "shared/tokens/scales.css");

function renderReact(el: ReactElement): Element {
  const host = document.createElement("div");
  document.body.appendChild(host);
  act(() => createRoot(host).render(el));
  return host.firstElementChild as Element;
}

function classesOf(el: Element): string[] {
  return (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
}

/** Strips comments so a rule mentioned in prose does not count. */
function cssSource(file: string): string {
  return fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

function walk(dir: string, exts: readonly string[], out: string[] = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, out);
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

describe("Icon and createIcon render every size", () => {
  it.each(SIZES)("codicon at %ipx", (size) => {
    for (const el of [
      renderReact(<Icon name="rocket" size={size} />),
      createIcon("rocket", size),
    ]) {
      expect(el.tagName.toLowerCase()).toBe("span");
      const cls = classesOf(el);
      expect(cls).toEqual(
        expect.arrayContaining([
          "codicon",
          "codicon-rocket",
          "ui-icon",
          `ui-icon-${size}`,
        ]),
      );
      // Exactly one size class, so the size can't be ambiguous.
      expect(cls.filter((c) => /^ui-icon-\d+$/.test(c))).toEqual([
        `ui-icon-${size}`,
      ]);
    }
  });

  it.each(SIZES)("Phosphor Duotone SVG at %ipx", (size) => {
    for (const el of [
      renderReact(<Icon name="search" size={size} />),
      createIcon("search", size),
    ]) {
      expect(el.tagName.toLowerCase()).toBe("svg");
      const cls = classesOf(el);
      expect(cls).toEqual(
        expect.arrayContaining([
          "phosphor-icon",
          "codicon",
          "codicon-search",
          "ui-icon",
          `ui-icon-${size}`,
        ]),
      );
      expect(el.getAttribute("width")).toBe(String(size));
      expect(el.getAttribute("height")).toBe(String(size));
      expect(el.innerHTML).toContain("<path");
    }
  });

  it.each(SIZES)("gap-icon SVG at %ipx", (size) => {
    for (const el of [
      renderReact(<Icon name="underline" size={size} />),
      createIcon("underline", size),
    ]) {
      expect(el.tagName.toLowerCase()).toBe("svg");
      expect(classesOf(el)).toEqual(
        expect.arrayContaining(["ui-icon", `ui-icon-${size}`]),
      );
      expect(el.getAttribute("width")).toBe(String(size));
      expect(el.getAttribute("height")).toBe(String(size));
    }
  });

  it("defaults to 16", () => {
    expect(iconModel("search").className).toContain("ui-icon-16");
    expect(classesOf(createIcon("search"))).toContain("ui-icon-16");
    expect(classesOf(renderReact(<Icon name="search" />))).toContain(
      "ui-icon-16",
    );
  });

  it("maps control sizes to 14/16/20", () => {
    expect(iconSizeForControl("sm")).toBe(14);
    expect(iconSizeForControl("md")).toBe(16);
    expect(iconSizeForControl("lg")).toBe(20);
  });
});

describe("icon size styles", () => {
  const css = cssSource(BUTTON_CSS);

  it.each(SIZES)(
    ".ui-icon-%i sets font-size, width and height from its token",
    (size) => {
      const rule = new RegExp(`\\.ui-icon-${size}\\s*\\{([^}]*)\\}`).exec(css);
      expect(rule).not.toBeNull();
      const body = rule?.[1] ?? "";
      for (const prop of ["font-size", "width", "height"]) {
        expect(body).toMatch(new RegExp(`${prop}:\\s*var\\(${TOKEN[size]}\\)`));
      }
    },
  );

  it("the tokens are 12/14/16/20px", () => {
    const scales = cssSource(SCALES_CSS);
    for (const size of SIZES) {
      expect(scales).toMatch(new RegExp(`${TOKEN[size]}:\\s*${size}px;`));
    }
  });

  it("has no codicon rule that pins a size over the size classes", () => {
    expect(css).not.toMatch(/\.ui-icon\.codicon/);
    expect(css).not.toMatch(/\.codicon\[class\*=/);
  });

  it("no other stylesheet restyles .ui-icon", () => {
    const offenders = walk(WEBVIEW, [".css"])
      .filter((f) => !f.endsWith(".generated.css") && f !== BUTTON_CSS)
      .filter((f) => /\.ui-icon(?![-\w])/.test(cssSource(f)))
      .map((f) => path.relative(WEBVIEW, f));
    expect(offenders).toEqual([]);
  });

  it("shared components don't resize the codicons they draw with createIcon", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(WEBVIEW, "shared/ui"), [".css"])) {
      for (const m of cssSource(file).matchAll(
        /([^{}]*\.codicon[^{}]*)\{([^}]*)\}/g,
      )) {
        if (/font-size|(?:^|[\s;])(?:width|height):/.test(m[2])) {
          offenders.push(`${path.basename(file)}: ${m[1].trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("call sites ask for 12, 14, 16 or 20 only", () => {
  const sources = walk(WEBVIEW, [".ts", ".tsx"]).filter(
    (f) => !f.endsWith(".d.ts"),
  );
  const patterns = [
    /\bcreateIcon\(\s*[^,()]+(?:\([^()]*\))?[^,()]*,\s*(\d+)\s*\)/g,
    /\biconModel\(\s*[^,()]+,\s*(\d+)\s*\)/g,
    /<Icon\b[^>]*\bsize=\{(\d+)\}/g,
  ];

  it("finds the literal sizes", () => {
    const found: string[] = [];
    for (const file of sources) {
      const src = fs.readFileSync(file, "utf8");
      for (const re of patterns) {
        for (const m of src.matchAll(re)) found.push(m[1]);
      }
    }
    // Sanity: the scan sees the call sites it guards.
    expect(found.length).toBeGreaterThan(20);
    expect(
      [...new Set(found)].filter((s) => !["12", "14", "16", "20"].includes(s)),
    ).toEqual([]);
  });
});
