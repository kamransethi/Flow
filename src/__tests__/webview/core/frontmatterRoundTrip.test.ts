/**
 * Frontmatter load/save pairing (spec 120, FR-003).
 *
 * The editor never lets TipTap see frontmatter: FrontmatterService splits it
 * off on load (editor.ts) and editorSync's restoreFrontmatter re-attaches it
 * on save. The syntax registry's frontmatter example — what the repo skill
 * teaches agents to write — must survive that pairing byte-for-byte. The
 * Playwright @roundtrip suite covers the same example through the real
 * editor; this pins the split/rejoin contract at the lowest layer.
 */

import { createFrontmatterService } from "../../../webview/core/frontmatterService";
import { restoreFrontmatter } from "../../../webview/core/editorSync";
import { SYNTAX_FEATURES } from "../../../services/markdownSyntax";

function frontmatterExample(): string {
  const feature = SYNTAX_FEATURES.find((f) => f.id === "frontmatter");
  if (!feature) throw new Error("frontmatter feature missing from registry");
  return feature.example;
}

describe("frontmatter split/rejoin round-trip", () => {
  it("restores the registry example unchanged when the document is frontmatter only", () => {
    const svc = createFrontmatterService();
    const example = frontmatterExample();

    const body = svc.loadFromDocument(example);
    expect(body).toBe("");
    expect(svc.getRawYaml()).toBe(
      "title: Release plan\nstatus: draft\nicon: ph:rocket",
    );

    expect(restoreFrontmatter(body, svc.getRawYaml())).toBe(`${example}\n`);
  });

  it("restores the registry example unchanged ahead of a body", () => {
    const svc = createFrontmatterService();
    const doc = `${frontmatterExample()}\n# Release plan\n\nShips in March.\n`;

    const body = svc.loadFromDocument(doc);
    expect(body).toBe("# Release plan\n\nShips in March.\n");
    expect(restoreFrontmatter(body, svc.getRawYaml())).toBe(doc);
  });

  it.each([
    ["one blank line", "\n"],
    ["two blank lines", "\n\n"],
    ["CRLF blank line", "\r\n"],
  ])("keeps %s between the frontmatter and the body (spec 135)", (_n, gap) => {
    const svc = createFrontmatterService();
    const doc = `---\ntitle: T\n---\n${gap}# Title\n`;
    const body = svc.loadFromDocument(doc);
    expect(svc.getBodySeparator()).toBe(gap);
    // The editor drops leading blank lines from the body it serializes.
    expect(
      restoreFrontmatter("# Title\n", svc.getRawYaml(), svc.getBodySeparator()),
    ).toBe(doc);
    expect(body.trimStart()).toBe("# Title\n");
  });

  it("forgets the separator when the next document has no frontmatter", () => {
    const svc = createFrontmatterService();
    svc.loadFromDocument("---\na: 1\n---\n\nx");
    svc.loadFromDocument("x");
    expect(svc.getBodySeparator()).toBe("");
  });

  it("leaves a document without frontmatter untouched", () => {
    const svc = createFrontmatterService();
    const body = svc.loadFromDocument("# Title\n");
    expect(restoreFrontmatter(body, svc.getRawYaml())).toBe("# Title\n");
  });
});

describe("frontmatter edits through the production service", () => {
  it("keeps comments, quoting, order, spacing and line endings when setting one key", () => {
    const svc = createFrontmatterService();
    const yaml = [
      "# owner block",
      "title: 'Quoted: yes'",
      "tags: [b,   a]",
      "owner:   flow",
    ].join("\n");
    const doc = `---\n${yaml}\n---\n\nBody\n`;
    const body = svc.loadFromDocument(doc);
    svc.setField("status", "draft");
    expect(
      restoreFrontmatter(body, svc.getRawYaml(), svc.getBodySeparator()),
    ).toBe(`---\n${yaml}\nstatus: draft\n---\n\nBody\n`);
  });

  it("refuses to rewrite malformed YAML on setField", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const svc = createFrontmatterService();
    svc.loadFromDocument("---\ntitle: Bad: colon\n---\nBody");
    const raw = svc.getRawYaml();
    svc.setField("status", "draft");
    expect(svc.getRawYaml()).toBe(raw);
    warn.mockRestore();
  });

  it("keeps comments and other keys when deleting one key", () => {
    const svc = createFrontmatterService();
    svc.loadFromDocument(
      "---\n# keep\ntitle: 'Doc'\nIcon: rocket\nstatus: draft\n---\nBody",
    );
    svc.deleteField("icon");
    expect(svc.getRawYaml()).toBe("# keep\ntitle: 'Doc'\nstatus: draft");
  });

  it("recognizes and restores an empty frontmatter block", () => {
    const svc = createFrontmatterService();
    const doc = "---\n---\n# Title\n";
    const body = svc.loadFromDocument(doc);
    expect(body).toBe("# Title\n");
    expect(svc.getRawYaml()).toBe("");
    expect(
      restoreFrontmatter(body, svc.getRawYaml(), svc.getBodySeparator()),
    ).toBe(doc);
  });

  it("recognizes a closing fence with trailing spaces", () => {
    const svc = createFrontmatterService();
    const body = svc.loadFromDocument("---\ntitle: T\n---   \nBody\n");
    expect(body).toBe("Body\n");
    expect(svc.getRawYaml()).toBe("title: T");
  });
});
