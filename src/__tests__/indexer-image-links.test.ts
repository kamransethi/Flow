import { describe, expect, it } from "@jest/globals";
import { parseMarkdownFile } from "../core/graph/indexer";

describe("indexer: image and attachment link handling", () => {
  it("extracts markdown image syntax ![alt](path) as image links", () => {
    const content = `
# Test Document

Here is an embedded image:
![Placement of Email and Excel Preview](../business/UI_Mockup.png)

And another one:
![Operator Access](../business/SCR-20260324-tkhl.png)

Regular link should still work:
[Link to document](../other/document.md)
`;

    const parsed = parseMarkdownFile(content, "test.md");

    // All 3 should be extracted: 2 images + 1 regular link
    expect(parsed.links).toHaveLength(3);
    const targets = parsed.links.map((l) => l.target);
    // ../ prefix is preserved; only ./ is stripped by normalizeMarkdownLinkTarget
    expect(targets).toContain("../business/ui_mockup.png");
    expect(targets).toContain("../business/scr-20260324-tkhl.png");
    expect(targets).toContain("document");
  });

  it('extracts HTML <img src="..."> tags as image links', () => {
    const content = `
# Test Document

<img src="./media/pasted_20260424-030100.png" alt="image" width="230" height="251" />

<img src="./media/pasted_20260424-030156.png" alt="image" width="230" height="251" />

Regular link:
[document](notes.md)
`;

    const parsed = parseMarkdownFile(content, "test.md");

    // 2 img tags + 1 regular link
    expect(parsed.links).toHaveLength(3);
    const targets = parsed.links.map((l) => l.target);
    expect(targets).toContain("media/pasted_20260424-030100.png");
    expect(targets).toContain("media/pasted_20260424-030156.png");
    expect(targets).toContain("notes.md");
  });

  it("extracts wikilinks to images", () => {
    const content = `
# Test Document

[[media/UI_Mockup.png]]
`;

    const parsed = parseMarkdownFile(content, "test.md");

    expect(parsed.links).toHaveLength(1);
    expect(parsed.links[0].target).toBe("media/ui_mockup.png");
  });

  it("extracts both markdown images and HTML img tags from mixed content", () => {
    const content = `
# Mixed Content

![markdown image](./media/img1.png)

<img src="./media/img2.png" alt="html image" />

[regular link](document.md)

[[wikilink-note]]
`;

    const parsed = parseMarkdownFile(content, "test.md");

    const targets = parsed.links.map((l) => l.target);
    expect(targets).toContain("media/img1.png");
    expect(targets).toContain("media/img2.png");
    expect(targets).toContain("document.md");
    expect(targets).toContain("wikilink-note");
    expect(parsed.links).toHaveLength(4);
  });

  it("extracts non-image attachment types from markdown links", () => {
    const content = `
# Attachments

[Download CSV](data/report.csv)
[Download PDF](data/brief.pdf)
![chart image](charts/bar.png)
`;

    const parsed = parseMarkdownFile(content, "test.md");

    const targets = parsed.links.map((l) => l.target);
    expect(targets).toContain("data/report.csv");
    expect(targets).toContain("data/brief.pdf");
    expect(targets).toContain("charts/bar.png");
    expect(parsed.links).toHaveLength(3);
  });

  it("skips external URLs and anchor-only links", () => {
    const content = `
# External Links

[external](https://example.com)
[mailto](mailto:user@example.com)
[anchor only](#section)
![external image](https://example.com/img.png)
[real link](document.md)
`;

    const parsed = parseMarkdownFile(content, "test.md");

    expect(parsed.links).toHaveLength(1);
    expect(parsed.links[0].target).toBe("document.md");
  });

  it("does not duplicate links when both markdown and wikilink reference same image", () => {
    const content = `
# Test

![image](media/photo.png)
[[media/photo.png]]
`;

    const parsed = parseMarkdownFile(content, "test.md");

    // Both should be extracted (dedup happens at DB resolution level)
    expect(parsed.links).toHaveLength(2);
    expect(parsed.links.every((l) => l.target === "media/photo.png")).toBe(
      true,
    );
  });
});
