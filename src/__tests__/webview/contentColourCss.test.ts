/**
 * Content colour contract (content review 7.5, 7.6, C-10, C-11, C-12, C-24):
 * the shared tokens exist in both Flow themes and the content CSS uses them
 * instead of literal colours.
 */
import * as fs from "fs";
import * as path from "path";

const WEBVIEW = path.join(__dirname, "../../webview");
const read = (rel: string): string =>
  fs.readFileSync(path.join(WEBVIEW, rel), "utf8");
const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule for ${selector}`);
  return css.slice(start, css.indexOf("}", start));
};

const light = read("shared/themes/flow-light.css");
const dark = read("shared/themes/flow-dark.css");

describe("theme tokens", () => {
  it.each([
    "--content-highlight-bg",
    "--search-result-bg",
    "--search-result-current-bg",
    "--search-result-current-shadow",
    "--alert-tint",
    "--alert-note-bg",
    "--hashtag-bg",
    "--panel-col-1",
    "--panel-row-mix",
  ])("%s is defined in both themes", (token) => {
    expect(light).toContain(`${token}:`);
    expect(dark).toContain(`${token}:`);
  });

  it("highlight is yellow at 35% light and 28% dark", () => {
    expect(light).toMatch(
      /--content-highlight-bg:\s*color-mix\(in srgb, var\(--yellow-300\) 35%/,
    );
    expect(dark).toMatch(
      /--content-highlight-bg:\s*color-mix\(in srgb, var\(--yellow-300\) 28%/,
    );
  });

  it("alert tints are 8% light and 14% dark", () => {
    expect(light).toMatch(/--alert-tint:\s*8%/);
    expect(dark).toMatch(/--alert-tint:\s*14%/);
  });

  it("search colours left semantic.css", () => {
    expect(read("shared/tokens/semantic.css")).not.toContain(
      "--search-result-bg:",
    );
  });
});

describe("content CSS", () => {
  it("blockquote has no fill, a 3px strong bar and muted text", () => {
    const quote = rule(
      read("extensions/githubAlerts.css"),
      ".markdown-editor blockquote",
    );
    expect(quote).toContain("background-color: transparent");
    expect(quote).toContain(
      "border-left: 3px solid var(--color-border-strong)",
    );
    expect(quote).toContain("color: var(--color-fg-muted)");
  });

  it("alert labels are not uppercased and icons are not CSS emoji", () => {
    const css = read("extensions/githubAlerts.css");
    expect(css).not.toMatch(/text-transform|letter-spacing|content:\s*'/);
  });

  it("links share one style with no literal hover tints", () => {
    const css = read("extensions/links.css");
    const link = rule(css, ".wikilink-valid");
    expect(link).toContain("color: var(--color-fg-link)");
    expect(link).toContain("color-mix(in srgb, currentColor 40%, transparent)");
    expect(rule(css, ".wikilink-broken")).toContain(
      "text-decoration-style: dashed",
    );
    // The editor's broken-link mark shares the broken rule's selector list.
    expect(css).toMatch(/\.link-guardian-broken,\s*\.wikilink-broken\s*\{/);
    expect(rule(css, ".wikilink-ambiguous")).toContain(
      "text-decoration-style: dotted",
    );
    expect(css).not.toMatch(/rgba\((234|26|123),/);
  });

  it("only spell check uses a wavy underline", () => {
    const wavy = [
      "extensions/links.css",
      "extensions/spellCheck.css",
      "extensions/htmlComment.css",
    ].filter((f) => /wavy/.test(read(f)));
    expect(wavy).toEqual(["extensions/spellCheck.css"]);
  });

  it("panels blend toward the page, not white, and size the icon from tokens", () => {
    const css = read("extensions/panels.css");
    expect(css).not.toMatch(/\bwhite\s+min\(/);
    expect(css).toContain("var(--color-bg)");
    expect(rule(css, ".panel-icon-glyph")).toContain(
      "font-size: var(--icon-size-lg)",
    );
  });
});

// ── Spec 144 (content polish) ─────────────────────────────────────────────

const stripComments = (css: string): string =>
  css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("content CSS has no literal spacing, font size, shadow or z-index (AC 3)", () => {
  const FILES = [
    "extensions/images.css",
    "editor.prose.css",
    "extensions/linkedContent.css",
  ];

  /** Declarations (prop: value) of a stylesheet, comments removed. */
  const declarations = (file: string): Array<[string, string]> =>
    [
      ...stripComments(read(file)).matchAll(
        /(?:^|[;{}\s])([a-z-]+)\s*:\s*([^;{}]+)/g,
      ),
    ].map((m) => [m[1], m[2].trim()] as [string, string]);

  // Pre-change count of margin/padding/gap declarations holding a px literal.
  // AC 3: none left, or strictly lower with the remainder justified.
  const SPACING_BEFORE: Record<string, number> = {
    "extensions/images.css": 5,
    "editor.prose.css": 3,
    "extensions/linkedContent.css": 13,
  };

  it.each(FILES)(
    "%s has fewer literal px spacing declarations than before",
    (file) => {
      const n = declarations(file).filter(
        ([prop, value]) =>
          /^(margin|padding|gap|row-gap|column-gap)(-[a-z]+)*$/.test(prop) &&
          /(?<![\w-])\d*\.?\d+px\b/.test(value.replace(/var\([^)]*\)/g, "")),
      ).length;
      expect(n).toBeLessThan(SPACING_BEFORE[file]);
    },
  );

  it.each(FILES)("%s has no px/rem/pt font-size", (file) => {
    const bad = declarations(file).filter(
      ([prop, value]) =>
        prop === "font-size" &&
        /(?<![\w-])\d*\.?\d+(px|rem|pt)\b/.test(
          value.replace(/var\([^)]*\)/g, ""),
        ),
    );
    expect(bad).toEqual([]);
  });

  it.each(FILES)("%s has no literal box-shadow or text-shadow", (file) => {
    const bad = declarations(file).filter(
      ([prop, value]) =>
        /^(box|text)-shadow$/.test(prop) &&
        !/^(none|inherit|initial|unset)$/.test(value) &&
        !value
          .split(/,(?![^(]*\))/)
          .every((p) => /^var\(--[\w-]+\)$/.test(p.trim())),
    );
    expect(bad).toEqual([]);
  });

  it.each(FILES)("%s has no raw z-index other than -1, 0, 1", (file) => {
    const bad = declarations(file).filter(
      ([prop, value]) =>
        prop === "z-index" &&
        /^-?\d+$/.test(value) &&
        ![-1, 0, 1].includes(Number(value)),
    );
    expect(bad).toEqual([]);
  });
});

describe("pdfViewerApp.ts has no literal colours (AC 4)", () => {
  const src = fs
    .readFileSync(path.join(WEBVIEW, "pdf-panel/pdfViewerApp.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("contains no hex or rgb()/hsl() literal", () => {
    const literals = [
      ...src.matchAll(
        /(?<![\w&#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?)\(\s*\d/g,
      ),
    ].map((m) => m[0]);
    expect(literals).toEqual([]);
  });

  it("the ts-literal-color baseline no longer has a pdfViewerApp row", () => {
    const baseline = JSON.parse(
      fs.readFileSync(
        path.join(
          __dirname,
          "../../../harness/checks/baselines/design-tokens-baseline.json",
        ),
        "utf8",
      ),
    ) as Record<string, Record<string, number>>;
    expect(Object.keys(baseline["ts-literal-color"] ?? {})).not.toContain(
      "src/webview/pdf-panel/pdfViewerApp.ts",
    );
  });
});

describe("spreadsheet (IronCalc) dark mapping (AC 8)", () => {
  const sheet = stripComments(read("spreadsheet-panel/spreadsheet-panel.css"));
  const rawSheet = read("spreadsheet-panel/spreadsheet-panel.css");

  it("maps IronCalc palette variables to Flow tokens under the dark theme", () => {
    const dark = [
      ...sheet.matchAll(
        /([^{}]*\[data-theme=["']?dark["']?\][^{}]*)\{([^{}]*)\}/g,
      ),
    ];
    const body = dark.map((m) => m[2]).join("\n");
    expect(body).toMatch(/--palette-sheet-default-text-color:\s*var\(--/);
    expect(body).toMatch(/--palette-sheet-header-background:\s*var\(--/);
    expect(body).toMatch(/--palette-sheet-grid-color:\s*var\(--/);
  });

  it("the dark mapping holds no literal colours", () => {
    const dark = [
      ...sheet.matchAll(
        /([^{}]*\[data-theme=["']?dark["']?\][^{}]*)\{([^{}]*)\}/g,
      ),
    ];
    for (const m of dark) {
      expect(m[2]).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d/);
    }
  });

  it("no longer claims that no font files are bundled", () => {
    expect(rawSheet).not.toMatch(/bundles no font/i);
    expect(rawSheet).not.toMatch(/no font files/i);
  });
});
