import {
  extractHeadings,
  findSection,
  generateGfmSlug,
  githubSlug,
  headingPlainText,
  legacySlug,
} from "../../shared/headingUtils";

describe("githubSlug", () => {
  it.each([
    ["Webview ↔ host message", "webview--host-message"],
    ["Menus, submenus and when clauses", "menus-submenus-and-when-clauses"],
    ["Host agent hand-off (spec 129)", "host-agent-hand-off-spec-129"],
    ["Recipe 7: Fix — the save path", "recipe-7-fix--the-save-path"],
    ["Café notes", "café-notes"],
    ["API_v2 notes", "api_v2-notes"],
    ["  Leading space", "--leading-space"],
    ["Ends with dash -", "ends-with-dash--"],
    ["日本語 見出し", "日本語-見出し"],
  ])("%s -> %s", (input, expected) => {
    expect(githubSlug(input)).toBe(expected);
  });
});

describe("legacySlug", () => {
  it("collapses hyphens and drops non-ASCII letters like Flow used to", () => {
    expect(legacySlug("Webview ↔ host message")).toBe("webview-host-message");
    expect(legacySlug("Café notes")).toBe("caf-notes");
    expect(legacySlug("  Recipe 7: Fix — the save path ")).toBe(
      "recipe-7-fix-the-save-path",
    );
  });
});

describe("generateGfmSlug", () => {
  it("uses the GitHub slug and suffixes duplicates", () => {
    const seen = new Set<string>();
    expect(generateGfmSlug("Webview ↔ host message", seen)).toBe(
      "webview--host-message",
    );
    expect(generateGfmSlug("A", seen)).toBe("a");
    expect(generateGfmSlug("A", seen)).toBe("a-1");
    expect(generateGfmSlug("A", seen)).toBe("a-2");
  });
});

describe("headingPlainText", () => {
  it.each([
    ["Use **bold** and _em_ and *it*", "Use bold and em and it"],
    ["See [the docs](docs/a.md) now", "See the docs now"],
    ["![logo](a.png) Brand", "logo Brand"],
    ["Link to [[Note|alias]] and [[Other]]", "Link to alias and Other"],
    ["The `__init__` method", "The __init__ method"],
    ["~~old~~ new", "old new"],
    ["<kbd>Ctrl</kbd> key", "Ctrl key"],
    ["snake_case_name", "snake_case_name"],
    ["  padded  ", "padded"],
  ])("%s -> %s", (input, expected) => {
    expect(headingPlainText(input)).toBe(expected);
  });
});

describe("extractHeadings", () => {
  it("returns level, plain text, raw, slugs and 0-based line", () => {
    const [h] = extractHeadings("intro\n## Use **bold** ↔ more ##\n");
    expect(h).toEqual({
      level: 2,
      text: "Use bold ↔ more",
      raw: "Use **bold** ↔ more",
      slug: "use-bold--more",
      legacySlug: "use-bold-more",
      line: 1,
    });
  });

  it("suffixes duplicate github and legacy slugs independently", () => {
    const hs = extractHeadings("# A\n## A\n## A ↔ B\n## A - B\n");
    expect(hs.map((h) => h.slug)).toEqual(["a", "a-1", "a--b", "a---b"]);
    expect(hs.map((h) => h.legacySlug)).toEqual(["a", "a-1", "a-b", "a-b-1"]);
  });

  it("skips ``` and ~~~ fences, matching the fence character", () => {
    const content = [
      "# Real",
      "```",
      "# not heading",
      "~~~",
      "# still not",
      "```",
      "~~~~",
      "# nope",
      "```",
      "~~~~",
      "## After",
    ].join("\n");
    expect(extractHeadings(content).map((h) => h.text)).toEqual([
      "Real",
      "After",
    ]);
  });

  it("skips YAML frontmatter at the top", () => {
    const content = "---\ntitle: x\n# not: a heading\n---\n# Title\n";
    const hs = extractHeadings(content);
    expect(hs.map((h) => [h.text, h.line])).toEqual([["Title", 4]]);
  });

  it("strips closing #s but keeps a # that is part of the text", () => {
    expect(
      extractHeadings("## Closed ###\n## C#\n#NoSpace\n").map((h) => h.text),
    ).toEqual(["Closed", "C#"]);
  });

  it("handles CRLF line endings", () => {
    expect(
      extractHeadings("# One\r\n\r\n## Two\r\n").map((h) => h.slug),
    ).toEqual(["one", "two"]);
  });
});

describe("findSection", () => {
  const doc = [
    "# Doc Title", // 0
    "intro",
    "## Recipes", // 2
    "recipes intro",
    "### Webview ↔ host message", // 4
    "message body",
    "#### Detail", // 6
    "detail body",
    "### Setting", // 8
    "setting body",
    "## Other", // 10
    "other body",
    "## Last", // 12
    "last body",
    "",
  ].join("\n");

  it("matches the GitHub slug and includes deeper subsections", () => {
    const s = findSection(doc, "webview--host-message");
    expect(s?.matchedBy).toBe("slug");
    expect(s?.heading.line).toBe(4);
    expect(s?.breadcrumb).toEqual(["Recipes", "Webview ↔ host message"]);
    expect(s?.body).toBe("message body\n#### Detail\ndetail body");
  });

  it("stops at the next heading of the same or higher level", () => {
    expect(findSection(doc, "#recipes")?.body).toBe(
      [
        "recipes intro",
        "### Webview ↔ host message",
        "message body",
        "#### Detail",
        "detail body",
        "### Setting",
        "setting body",
      ].join("\n"),
    );
    expect(findSection(doc, "setting")?.body).toBe("setting body");
  });

  it("runs the last section to the end of the file", () => {
    expect(findSection(doc, "last")?.body).toBe("last body");
  });

  it("falls back to the legacy collapsed slug", () => {
    const s = findSection(doc, "webview-host-message");
    expect(s?.matchedBy).toBe("legacy");
    expect(s?.heading.text).toBe("Webview ↔ host message");
  });

  it("matches heading text case-insensitively (wikilink form)", () => {
    const s = findSection(doc, "webview ↔ HOST message");
    expect(s?.matchedBy).toBe("text");
    expect(s?.heading.line).toBe(4);
  });

  it("decodes percent-encoded fragments", () => {
    expect(
      findSection("# Café notes\nbody\n", "#caf%C3%A9-notes")?.matchedBy,
    ).toBe("slug");
  });

  it("matches a fragment whose GitHub slug equals a heading slug", () => {
    const s = findSection("# Title\n## Set Up\nx\n", "set-up!");
    expect(s?.matchedBy).toBe("text");
    expect(s?.heading.text).toBe("Set Up");
  });

  it("includes a level-1 heading itself in its breadcrumb", () => {
    expect(findSection(doc, "doc-title")?.breadcrumb).toEqual(["Doc Title"]);
  });

  it("returns null for a missing or empty fragment", () => {
    expect(findSection(doc, "nope")).toBeNull();
    expect(findSection(doc, "")).toBeNull();
    expect(findSection(doc, "#")).toBeNull();
  });

  it("tolerates a malformed percent-encoding", () => {
    expect(findSection(doc, "%E0%A4%A")).toBeNull();
  });
});
