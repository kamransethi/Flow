/** @jest-environment node */
/**
 * harness/checks/lint-design-tokens.js (npm run lint:css), run against fixture
 * source trees (LINT_CSS_ROOT) with only the rule under test enabled
 * (LINT_CSS_RULES). UX review Phase 7: every rule is an error, literal
 * values ratchet through harness/checks/baselines/design-tokens-baseline.json.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const LINT_SCRIPT = path.resolve(__dirname, "../checks/lint-design-tokens.js");

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-css-fixture-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

const css = (relPath: string, content: string) =>
  write(`src/webview/${relPath}`, content);

function baseline(rule: string, counts: Record<string, number>): void {
  write(
    "harness/checks/baselines/design-tokens-baseline.json",
    JSON.stringify({ [rule]: counts }),
  );
}

function lint(rule: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [LINT_SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, LINT_CSS_ROOT: root, LINT_CSS_RULES: rule },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describe("unlayered", () => {
  it("fails on a style rule outside @layer", () => {
    css("a.css", ".a { color: var(--color-fg); }\n");
    const r = lint("unlayered");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/a.css:1");
  });

  it("accepts rules inside a layer and top-level @import, @font-face, @keyframes", () => {
    css(
      "a.css",
      '@import "./b.css";\n@font-face { font-family: x; }\n@keyframes k { to { opacity: 1; } }\n@layer features {\n.a { color: var(--color-fg); }\n@media (min-width: 1px) { .b { color: var(--color-fg); } }\n}\n',
    );
    expect(lint("unlayered").status).toBe(0);
  });

  it("fails on a top-level @media block", () => {
    css("a.css", "@media print { .a { display: none; } }\n");
    expect(lint("unlayered").status).toBe(1);
  });
});

describe("important", () => {
  it("fails on !important in a file that is not allow-listed", () => {
    css(
      "a.css",
      "@layer features { .a { display: none !important; /* !important: x */ } }\n",
    );
    const r = lint("important");
    expect(r.status).toBe(1);
    expect(r.output).toContain("allow-list permits 0");
  });

  it("requires the reason comment even in an allow-listed file", () => {
    css(
      "extensions/tables.css",
      "@layer content { .a { width: 1px !important; } }\n",
    );
    const r = lint("important");
    expect(r.status).toBe(1);
    expect(r.output).toContain("!important: <reason>");
  });

  it("accepts an allow-listed !important with a reason", () => {
    css(
      "extensions/tables.css",
      "@layer content { .a { width: 1px !important; /* !important: inline width */ } }\n",
    );
    expect(lint("important").status).toBe(0);
  });
});

describe("transition-all", () => {
  it("fails on transition: all", () => {
    css("a.css", "@layer ui { .a { transition: all 0.2s; } }\n");
    expect(lint("transition-all").status).toBe(1);
  });

  it("accepts a property list", () => {
    css(
      "a.css",
      "@layer ui { .a { transition: opacity 0.2s, color 0.2s; } }\n",
    );
    expect(lint("transition-all").status).toBe(0);
  });
});

describe("duplicate-class", () => {
  it("fails when two files hold the base rule of one class", () => {
    css("a.css", "@layer ui { .x { color: var(--color-fg); } }\n");
    css("b.css", "@layer features { .x:hover { color: var(--color-fg); } }\n");
    const r = lint("duplicate-class");
    expect(r.status).toBe(1);
    expect(r.output).toContain(".x has a base rule in 2 files");
  });

  it("allows contextual and modifier rules in another file", () => {
    css("a.css", "@layer ui { .x { color: var(--color-fg); } }\n");
    css(
      "b.css",
      "@layer features { .panel .x { color: var(--color-fg); } .x.is-open { color: var(--color-fg); } }\n",
    );
    expect(lint("duplicate-class").status).toBe(0);
  });
});

describe("file-size", () => {
  it("fails on a CSS file over 500 lines", () => {
    css("a.css", "@layer ui {\n" + "/* x */\n".repeat(500) + "}\n");
    expect(lint("file-size").status).toBe(1);
  });
});

describe("undefined-var", () => {
  it("fails on a var() nothing defines", () => {
    css("a.css", "@layer ui { .a { color: var(--nope); } }\n");
    const r = lint("undefined-var");
    expect(r.status).toBe(1);
    expect(r.output).toContain("var(--nope)");
  });

  it("accepts names defined in CSS, Tailwind @theme or TS setProperty", () => {
    css(
      "a.css",
      "@theme inline { --color-x: red; }\n@layer ui { :root { --a: 1px; } .a { width: var(--a); color: var(--color-x); height: var(--b); } }\n",
    );
    write("src/webview/b.ts", 'el.style.setProperty("--b", "1px");\n');
    expect(lint("undefined-var").status).toBe(0);
  });
});

describe("retired-token", () => {
  it("fails on a retired legacy alias in CSS and TS", () => {
    css("a.css", "@layer ui { .a { color: var(--text-primary); } }\n");
    write("src/webview/b.ts", 'const c = "var(--accent-blue)";\n');
    const r = lint("retired-token");
    expect(r.status).toBe(1);
    expect(r.output).toContain("use --color-fg");
    expect(r.output).toContain("use --color-accent");
  });
});

describe("layer-entry", () => {
  const build = (entry: string) =>
    write(
      "scripts/build-webview.js",
      `const e = [{ in: '${entry}', out: 'x' }];\n`,
    );

  it("fails when an entry's first import is not the layer order", () => {
    build("src/webview/entry.ts");
    write(
      "src/webview/entry.ts",
      'import { x } from "./x";\nimport "./a.css";\n',
    );
    css("a.css", '@import "./shared/layers.css";\n');
    css("shared/layers.css", "@layer base, ui;\n");
    expect(lint("layer-entry").status).toBe(1);
  });

  it("accepts an entry whose first import leads to shared/layers.css", () => {
    build("src/webview/entry.ts");
    write(
      "src/webview/entry.ts",
      'import "./a.css";\nimport { x } from "./x";\n',
    );
    css("a.css", '/* vendor */\n@import "./shared/layers.css";\n');
    css("shared/layers.css", "@layer base, ui;\n");
    expect(lint("layer-entry").status).toBe(0);
  });

  it("fails on a Tailwind entry that imports tailwindcss first", () => {
    css("x.tw.css", '@import "tailwindcss";\n@import "./shared/layers.css";\n');
    css("shared/layers.css", "@layer base, ui;\n");
    expect(lint("layer-entry").status).toBe(1);
  });

  it("accepts a listed CSS-free entry, and rejects it if it starts importing CSS", () => {
    const entry = "src/webview/lazy.ts";
    build(entry);
    write(
      "harness/checks/baselines/layer-entry-exempt.json",
      JSON.stringify({ [entry]: "no stylesheet of its own" }),
    );
    write(entry, 'import { x } from "./x";\n');
    expect(lint("layer-entry").status).toBe(0);

    write(entry, 'import "./a.css";\n');
    css("a.css", '@import "./shared/layers.css";\n');
    expect(lint("layer-entry").status).toBe(1);
  });

  it("fails on a stale CSS-free entry exemption", () => {
    build("src/webview/entry.ts");
    write(
      "src/webview/entry.ts",
      'import "./a.css";\n',
    );
    css("a.css", '@import "./shared/layers.css";\n');
    css("shared/layers.css", "@layer base, ui;\n");
    write(
      "harness/checks/baselines/layer-entry-exempt.json",
      JSON.stringify({ "src/webview/gone.ts": "removed entry" }),
    );
    const r = lint("layer-entry");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale CSS-free entry exemption");
  });
});

describe("literal values (shrink-only baseline)", () => {
  it("fails on a literal shadow, radius, font size or colour that is not baselined", () => {
    css(
      "a.css",
      "@layer ui { .a { box-shadow: 0 1px 2px var(--shadow-color); border-radius: 3px; font-size: 15px; color: rgb(1, 2, 3); } }\n",
    );
    expect(lint("literal-shadow").status).toBe(1);
    expect(lint("literal-radius").status).toBe(1);
    expect(lint("literal-font-size").status).toBe(1);
    expect(lint("literal-color").status).toBe(1);
  });

  it("accepts tokens, relative font sizes and token-built colours", () => {
    css(
      "a.css",
      "@layer ui { .a { box-shadow: var(--elev-1); border-radius: var(--r-md) var(--r-md) 0 0; font-size: 0.9em; color: rgba(var(--x-rgb), 0.5); } }\n",
    );
    for (const rule of [
      "literal-shadow",
      "literal-radius",
      "literal-font-size",
      "literal-color",
    ]) {
      expect(lint(rule).status).toBe(0);
    }
  });

  it("exempts the token layers", () => {
    css(
      "shared/themes/t.css",
      "@layer tokens { :root { --x: rgb(1, 2, 3); } .a { color: rgb(1, 2, 3); } }\n",
    );
    expect(lint("literal-color").status).toBe(0);
  });

  it("accepts a baselined count, fails when it rises, and flags a stale entry", () => {
    css("a.css", "@layer ui { .a { border-radius: 3px; } }\n");
    baseline("literal-radius", { "src/webview/a.css": 1 });
    expect(lint("literal-radius").status).toBe(0);

    css(
      "a.css",
      "@layer ui { .a { border-radius: 3px; } .b { border-radius: 5px; } }\n",
    );
    expect(lint("literal-radius").status).toBe(1);

    css("a.css", "@layer ui { .a { border-radius: var(--r-sm); } }\n");
    const r = lint("literal-radius");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline");
  });

  it("counts literal colours in webview TS", () => {
    write(
      "src/webview/a.ts",
      'const c = "#ff0000"; // #00ff00 in a comment is ignored\n',
    );
    const r = lint("ts-literal-color");
    expect(r.status).toBe(1);
    expect(r.output).toContain("#ff0000");
    expect(r.output).not.toContain("#00ff00");
  });
});

describe("z-index", () => {
  it("fails on a global raw z-index and baselines a small local one", () => {
    css("a.css", "@layer ui { .a { z-index: 1000; } }\n");
    expect(lint("z-index").status).toBe(1);
    css("a.css", "@layer ui { .a { z-index: 5; } .b { z-index: 1; } }\n");
    expect(lint("z-index").status).toBe(0);
    expect(lint("literal-z-index").status).toBe(1);
  });
});

// Spec 144 (content polish), AC 2 and 3: literal px spacing ratchets through
// the same shrink-only baseline as the other literal-value rules.
describe("literal-spacing (shrink-only baseline)", () => {
  it.each([
    ["padding", "padding: 12px"],
    ["margin", "margin: 0 8px"],
    ["margin-top", "margin-top: 6px"],
    ["padding-left", "padding-left: 30px"],
    ["gap", "gap: 4px"],
    ["row-gap", "row-gap: 4px"],
    ["column-gap", "column-gap: 10px"],
  ])("fails on a literal px %s that is not baselined", (_prop, decl) => {
    css("a.css", `@layer ui { .a { ${decl}; } }\n`);
    const r = lint("literal-spacing");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/a.css:1");
  });

  it("accepts tokens, zero, auto, percentages and viewport units", () => {
    css(
      "a.css",
      "@layer ui { .a { padding: var(--space-8) var(--space-16); margin: 0 auto; gap: var(--flow-space-3); padding-inline: clamp(var(--space-8), 4vw, var(--space-32)); margin-top: 50%; } }\n",
    );
    expect(lint("literal-spacing").status).toBe(0);
  });

  it("does not treat a px border width or size as spacing", () => {
    css(
      "a.css",
      "@layer ui { .a { border: 1px solid var(--color-border); width: 24px; height: 24px; } }\n",
    );
    expect(lint("literal-spacing").status).toBe(0);
  });

  it("exempts the token layers", () => {
    css(
      "shared/tokens/scales.css",
      "@layer tokens { :root { --space-4: 4px; --x: 12px; } .a { padding: 4px; } }\n",
    );
    expect(lint("literal-spacing").status).toBe(0);
  });

  it("accepts a baselined count", () => {
    css("a.css", "@layer ui { .a { padding: 3px; } }\n");
    baseline("literal-spacing", { "src/webview/a.css": 1 });
    expect(lint("literal-spacing").status).toBe(0);
  });

  it("fails when the count rises above the baseline", () => {
    css("a.css", "@layer ui { .a { padding: 3px; } .b { margin: 5px; } }\n");
    baseline("literal-spacing", { "src/webview/a.css": 1 });
    const r = lint("literal-spacing");
    expect(r.status).toBe(1);
    expect(r.output).toContain("baseline allows 1");
  });

  it("fails on a stale baseline entry higher than the real count", () => {
    css("a.css", "@layer ui { .a { padding: var(--space-4); } }\n");
    baseline("literal-spacing", { "src/webview/a.css": 2 });
    const r = lint("literal-spacing");
    expect(r.status).toBe(1);
    expect(r.output).toContain("stale baseline");
  });

  it("fails for a file with a literal that has no baseline entry at all", () => {
    css("a.css", "@layer ui { .a { padding: 3px; } }\n");
    css("b.css", "@layer ui { .b { padding: 3px; } }\n");
    baseline("literal-spacing", { "src/webview/a.css": 1 });
    const r = lint("literal-spacing");
    expect(r.status).toBe(1);
    expect(r.output).toContain("src/webview/b.css");
  });
});

describe("real repository baseline (spec 144)", () => {
  const REPO = path.resolve(__dirname, "../..");
  const realBaseline = JSON.parse(
    fs.readFileSync(
      path.join(REPO, "harness/checks/baselines/design-tokens-baseline.json"),
      "utf8",
    ),
  ) as Record<string, Record<string, number>>;

  it("has a literal-spacing section for the remaining literals", () => {
    expect(
      Object.keys(realBaseline["literal-spacing"] ?? {}).length,
    ).toBeGreaterThan(0);
  });

  it("the real tree passes lint:css for the spacing rule", () => {
    const result = spawnSync(process.execPath, [LINT_SCRIPT], {
      encoding: "utf8",
      env: {
        ...process.env,
        LINT_CSS_ROOT: REPO,
        LINT_CSS_RULES: "literal-spacing",
      },
    });
    expect(result.stdout + result.stderr).not.toMatch(/✗/);
    expect(result.status).toBe(0);
  });

  it("linkedContent.css and pdfViewerApp.ts leave the font-size, shadow, z-index and colour baselines", () => {
    const rows: Array<[string, string]> = [
      ["literal-shadow", "src/webview/extensions/linkedContent.css"],
      ["literal-font-size", "src/webview/extensions/linkedContent.css"],
      ["literal-z-index", "src/webview/extensions/linkedContent.css"],
      ["ts-literal-color", "src/webview/pdf-panel/pdfViewerApp.ts"],
    ];
    for (const [rule, file] of rows) {
      expect(Object.keys(realBaseline[rule] ?? {})).not.toContain(file);
    }
  });

  it("the real tree passes the whole lint:css audit", () => {
    const result = spawnSync(process.execPath, [LINT_SCRIPT], {
      encoding: "utf8",
      env: { ...process.env, LINT_CSS_ROOT: REPO },
    });
    expect(result.stdout + result.stderr).not.toMatch(/✗/);
    expect(result.status).toBe(0);
  });
});
