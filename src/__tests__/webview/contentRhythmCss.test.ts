/**
 * Spec 144 (content polish), AC 1 and 7: CSS-text guard for the container
 * rhythm rule and the viewport-scaled side padding. The computed-style proof
 * is src/__tests__/playwright/content-rhythm.spec.ts.
 */
import * as fs from "fs";
import * as path from "path";

const prose = fs
  .readFileSync(
    path.resolve(__dirname, "../../webview/editor.prose.css"),
    "utf8",
  )
  .replace(/\/\*[\s\S]*?\*\//g, "");

/** Every `selector { body }` pair of a flat stylesheet region. */
function rules(css: string): Array<{ selector: string; body: string }> {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim(),
    body: m[2],
  }));
}

describe("container rhythm (AC 1)", () => {
  it("a rule spaces following blocks inside blockquote, li and td with --flow-space-3", () => {
    const rule = rules(prose).find(
      (r) =>
        /\bblockquote\b/.test(r.selector) &&
        /\bli\b/.test(r.selector) &&
        /\btd\b/.test(r.selector) &&
        />\s*\*\s*\+\s*\*/.test(r.selector),
    );
    expect(rule).toBeDefined();
    expect(rule?.body).toMatch(/margin-top:\s*var\(--flow-space-3\)/);
  });

  it("the rule covers the alert as well as the quote", () => {
    const covered = rules(prose).some(
      (r) =>
        /github-alert/.test(r.selector) &&
        />\s*\*\s*\+\s*\*/.test(r.selector) &&
        /margin-top:\s*var\(--flow-space-3\)/.test(r.body),
    );
    expect(covered).toBe(true);
  });

  it("keeps the li > p zero margins and the top-level rhythm rules", () => {
    const liP = rules(prose).find((r) => /li\s*>\s*p\s*$/.test(r.selector));
    expect(liP?.body).toMatch(/margin-top:\s*0/);
    expect(liP?.body).toMatch(/margin-bottom:\s*0/);
    expect(prose).toMatch(
      /\.markdown-editor\s*>\s*\*\s*\+\s*\*\s*\{[^}]*var\(--flow-space-3\)/,
    );
  });
});

describe("side padding (AC 7)", () => {
  const editorRule = rules(prose).find(
    (r) => r.selector === ".markdown-editor",
  );

  it("is no longer the fixed 15px 30px", () => {
    expect(editorRule).toBeDefined();
    expect(editorRule?.body).not.toMatch(/padding:\s*15px\s+30px/);
  });

  it("scales with the viewport and is built from tokens, not px literals", () => {
    const padding = (editorRule?.body ?? "").match(
      /padding(?:-inline|-left|-right)?:\s*([^;]+);/g,
    );
    expect(padding).not.toBeNull();
    const joined = (padding ?? []).join(" ");
    expect(joined).toMatch(/(clamp|min|max|calc)\(/);
    expect(joined).toMatch(/\d(vw|cqw|svw|dvw|vi|cqi)\b/);
    expect(joined).toMatch(/var\(--/);
    expect(joined).not.toMatch(/\d+px/);
  });
});
