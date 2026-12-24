/**
 * Integration tests for rewriteMarkdownLinksInContent.
 *
 * Pure function — no VS Code APIs, no filesystem I/O. Uses real path arithmetic
 * against synthetic absolute paths so results are deterministic on all platforms.
 */

import { describe, it, expect } from "@jest/globals";
import { rewriteMarkdownLinksInContent } from "../../../core/graph/markdownLinkRename";

// Use POSIX-style paths for cross-platform test predictability.
const WS = "/workspace";

describe("rewriteMarkdownLinksInContent — same-directory links", () => {
  const source = `${WS}/docs/source.md`;
  const oldTarget = `${WS}/docs/old-name.md`;
  const newTarget = `${WS}/docs/new-name.md`;

  it("rewrites a plain sibling link", () => {
    const result = rewriteMarkdownLinksInContent(
      "See [notes](./old-name.md) for details.",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [notes](./new-name.md) for details.");
  });

  it("rewrites a link without explicit ./ prefix", () => {
    const result = rewriteMarkdownLinksInContent(
      "See [notes](old-name.md) for more.",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [notes](./new-name.md) for more.");
  });

  it("preserves an anchor fragment after the path", () => {
    const result = rewriteMarkdownLinksInContent(
      "See [notes](./old-name.md#section-two) here.",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [notes](./new-name.md#section-two) here.");
  });

  it("preserves a title attribute after the href", () => {
    const result = rewriteMarkdownLinksInContent(
      `See [notes](./old-name.md "My Title") here.`,
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe(`See [notes](./new-name.md "My Title") here.`);
  });

  it("rewrites multiple links in one file", () => {
    const content = [
      "First [link](./old-name.md).",
      "Second [link](old-name.md#h2) here.",
      "Third [unrelated](./other.md) untouched.",
    ].join("\n");
    const result = rewriteMarkdownLinksInContent(
      content,
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe(
      [
        "First [link](./new-name.md).",
        "Second [link](./new-name.md#h2) here.",
        "Third [unrelated](./other.md) untouched.",
      ].join("\n"),
    );
  });

  it("does not touch image links to other files", () => {
    const content = "![screenshot](./screenshot.png)";
    const result = rewriteMarkdownLinksInContent(
      content,
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe(content);
  });
});

describe("rewriteMarkdownLinksInContent — cross-directory links", () => {
  it("rewrites a link from a child directory to the workspace root", () => {
    const source = `${WS}/docs/subdir/source.md`;
    const oldTarget = `${WS}/docs/old-name.md`;
    const newTarget = `${WS}/docs/new-name.md`;

    const result = rewriteMarkdownLinksInContent(
      "See [parent](../old-name.md).",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [parent](../new-name.md).");
  });

  it("rewrites a link from sibling directory", () => {
    // source is in /workspace/a/, target moves from /workspace/b/old.md → /workspace/b/new.md
    const source = `${WS}/a/source.md`;
    const oldTarget = `${WS}/b/old.md`;
    const newTarget = `${WS}/b/new.md`;

    const result = rewriteMarkdownLinksInContent(
      "See [over](../b/old.md).",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [over](../b/new.md).");
  });

  it("rewrites a link from parent directory to child", () => {
    const source = `${WS}/source.md`;
    const oldTarget = `${WS}/docs/old.md`;
    const newTarget = `${WS}/docs/new.md`;

    const result = rewriteMarkdownLinksInContent(
      "Deep [link](./docs/old.md).",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("Deep [link](./docs/new.md).");
  });

  it("correctly handles a rename that moves the file to another directory", () => {
    const source = `${WS}/docs/source.md`;
    const oldTarget = `${WS}/docs/old.md`;
    const newTarget = `${WS}/archive/old.md`; // moved, same filename

    const result = rewriteMarkdownLinksInContent(
      "See [link](./old.md).",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [link](../archive/old.md).");
  });
});

describe("rewriteMarkdownLinksInContent — links that must NOT be rewritten", () => {
  const source = `${WS}/docs/source.md`;
  const oldTarget = `${WS}/docs/old-name.md`;
  const newTarget = `${WS}/docs/new-name.md`;

  it("leaves https:// URLs untouched", () => {
    const content = "[ext](https://example.com/old-name.md)";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });

  it("leaves http:// URLs untouched", () => {
    const content = "[ext](http://example.com)";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });

  it("leaves mailto: links untouched", () => {
    const content = "[email](mailto:user@example.com)";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });

  it("leaves anchor-only links untouched", () => {
    const content = "[section](#heading)";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });

  it("leaves links to different files untouched", () => {
    const content = "See [other](./other-file.md) here.";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });

  it("leaves wikilinks [[...]] untouched", () => {
    const content = "See [[old-name]] here.";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });

  it("returns content unchanged when old === new target", () => {
    const content = "See [link](./old-name.md).";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, oldTarget),
    ).toBe(content);
  });
});

describe("rewriteMarkdownLinksInContent — image links", () => {
  const source = `${WS}/docs/source.md`;

  it("rewrites an image link that points to a renamed .md file (unusual but correct)", () => {
    const oldTarget = `${WS}/docs/old.md`;
    const newTarget = `${WS}/docs/new.md`;
    const result = rewriteMarkdownLinksInContent(
      "![fig](./old.md)",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("![fig](./new.md)");
  });

  it("does not touch image links to unrelated image files", () => {
    const oldTarget = `${WS}/docs/old.md`;
    const newTarget = `${WS}/docs/new.md`;
    const content = "![screenshot](./screenshot.png)";
    expect(
      rewriteMarkdownLinksInContent(content, source, oldTarget, newTarget),
    ).toBe(content);
  });
});

describe("rewriteMarkdownLinksInContent — percent-encoded hrefs", () => {
  const source = `${WS}/docs/source.md`;
  const oldTarget = `${WS}/docs/my file.md`;
  const newTarget = `${WS}/docs/my-file.md`;

  it("decodes percent-encoded spaces before comparing", () => {
    const result = rewriteMarkdownLinksInContent(
      "See [link](./my%20file.md).",
      source,
      oldTarget,
      newTarget,
    );
    expect(result).toBe("See [link](./my-file.md).");
  });
});

describe("rewriteMarkdownLinksInContent — HTML img tags and angle-bracket hrefs", () => {
  it("rewrites <img src> tags pointing at the moved file", () => {
    const content = '<img src="./old/photo.png" alt="x">';
    const result = rewriteMarkdownLinksInContent(
      content,
      "/ws/docs/page.md",
      "/ws/docs/old/photo.png",
      "/ws/docs/new/photo.png",
    );
    expect(result).toBe('<img src="./new/photo.png" alt="x">');
  });

  it("rewrites angle-bracket-escaped hrefs", () => {
    const content = "[report](<./old/my report.pdf>)";
    const result = rewriteMarkdownLinksInContent(
      content,
      "/ws/docs/page.md",
      "/ws/docs/old/my report.pdf",
      "/ws/docs/new/my report.pdf",
    );
    expect(result).toBe("[report](<./new/my report.pdf>)");
  });
});
