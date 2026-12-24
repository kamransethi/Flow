/** @jest-environment jsdom */

/**
 * Spec 146 AC 7: frontmatter and body are independent. The raw YAML block and
 * its separator come back byte for byte when the YAML is unchanged, a
 * frontmatter-only edit leaves the body bytes alone, and a file without
 * frontmatter gains none. Uses the real FrontmatterService split and
 * `restoreFrontmatter`, as the save path does.
 */

import { createFrontmatterService } from "../../../webview/core/frontmatterService";
import { restoreFrontmatter } from "../../../webview/core/editorSync";
import { makeLoadedEditor, replaceWord } from "../../helpers/sourceMapEditor";

const YAML = [
  "# a leading comment",
  "title:   'Quoted   title'",
  "tags: [b, a,   c]",
  "zeta: 1",
  "alpha:",
  '    nested: "x"   # trailing comment',
].join("\n");
const BODY =
  "* star bullet\n* second\n\nThe quick brown fox with _emph_.\n\nSetext\n======\n";

function open(full: string) {
  const fm = createFrontmatterService();
  const body = fm.loadFromDocument(full);
  return { fm, fx: makeLoadedEditor(body) };
}

function saveFull(
  fm: ReturnType<typeof createFrontmatterService>,
  md: string,
): string {
  return restoreFrontmatter(md, fm.getRawYaml(), fm.getBodySeparator());
}

describe("AC7: frontmatter", () => {
  it.each(["\n", "\n\n", ""])(
    "an unchanged YAML block (separator %j) is byte-identical after a body edit",
    (sep) => {
      const full = `---\n${YAML}\n---\n${sep}${BODY}`;
      const { fm, fx } = open(full);
      fx.edit((d) => replaceWord(d, "quick", "slow"));
      expect(saveFull(fm, fx.save())).toBe(full.replace("quick", "slow"));
    },
  );

  it("a frontmatter-only edit leaves the body byte-identical", () => {
    const full = `---\n${YAML}\n---\n\n${BODY}`;
    const { fm, fx } = open(full);
    fm.setAll(`${YAML}\nextra: true`);
    expect(saveFull(fm, fx.save())).toBe(
      `---\n${YAML}\nextra: true\n---\n\n${BODY}`,
    );
  });

  it("a file with no frontmatter gains none", () => {
    const { fm, fx } = open(BODY);
    fx.edit((d) => replaceWord(d, "quick", "slow"));
    const out = saveFull(fm, fx.save());
    expect(out).toBe(BODY.replace("quick", "slow"));
    expect(out.startsWith("---")).toBe(false);
  });

  it("an unchanged document with frontmatter saves exactly as opened", () => {
    const full = `---\n${YAML}\n---\n\n${BODY}`;
    const { fm, fx } = open(full);
    expect(saveFull(fm, fx.save())).toBe(full);
  });
});
