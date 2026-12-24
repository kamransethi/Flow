/** @jest-environment node */
/**
 * Spec 145 AC 15: AGENTS.md lists each newly enforced rule under "Enforced"
 * with its rule id and no longer under "Not yet enforced".
 */
import * as fs from "fs";
import * as path from "path";
import { createRequire } from "module";

const ROOT = path.resolve(__dirname, "../..");
const agents = fs.readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");
const marker = agents.indexOf("**Not yet enforced**");
const enforced = agents.slice(0, marker);
const notYet = agents.slice(marker, agents.indexOf("## Settled decisions"));

describe("AGENTS.md invariants after the lint ratchets", () => {
  it("has both an Enforced table and a Not yet enforced list", () => {
    expect(marker).toBeGreaterThan(0);
    expect(notYet.length).toBeGreaterThan(20);
  });

  it.each([
    "no-restricted-imports",
    "no-explicit-any",
    "max-lines",
    "no-console",
    "raw-post-message",
    "literal-message-type",
    "output-channel",
    "show-message",
    "debug-spec",
    "lm-tools",
    "webview-html-shell",
    "diagram-cli-seam",
  ])("names rule id %s under Enforced", (id) => {
    expect(enforced).toContain(id);
  });

  it.each([
    ["prosemirror", /@tiptap\/pm/],
    ["as any", /as any/],
    ["show*Message", /show\*Message/],
    ["runProcess", /runProcess/],
    ["output channels", /[Oo]utput channels/],
    ["raw postMessage", /\.postMessage\(/],
  ])("no longer lists %s as not yet enforced", (_n, re) => {
    expect(notYet).not.toMatch(re);
  });

  it("keeps lint:docs green on the real tree", () => {
    const { lintDocs } = createRequire(__filename)(
      path.join(ROOT, "harness/checks/lint-docs.js"),
    ) as { lintDocs(root: string): { problems: string[] } };
    expect(lintDocs(ROOT).problems).toEqual([]);
  });

  it("keeps lint:specs green on the real tree", () => {
    const { lintSpecs } = createRequire(__filename)(
      path.join(ROOT, "harness/checks/lint-specs.js"),
    ) as { lintSpecs(root: string): { checked: number; problems: string[] } };
    expect(lintSpecs(ROOT).problems).toEqual([]);
  });

  it("keeps the session state under 40 physical lines", () => {
    const state = fs
      .readFileSync(path.join(ROOT, "harness/state/STATE.md"), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/\n$/, "");
    expect(state.split("\n").length).toBeLessThanOrEqual(40);
  });
});
