import {
  chunkMarkdown,
  CHUNKER_VERSION,
} from "../../../core/graph/semanticChunker";

function bodies(content: string): string[] {
  return chunkMarkdown(content).map((c) => content.slice(c.start, c.end));
}

describe("chunkMarkdown", () => {
  it("has a version", () => {
    expect(CHUNKER_VERSION).toBe(2);
  });

  it("returns nothing for empty or whitespace content", () => {
    expect(chunkMarkdown("")).toEqual([]);
    expect(chunkMarkdown("  \n\n\t\n")).toEqual([]);
  });

  it("keeps text before the first heading with an empty header path", () => {
    const content = "Intro line.\n\n# Title\n\nBody.";
    const chunks = chunkMarkdown(content);
    expect(chunks[0]).toMatchObject({ headerPath: "", text: "Intro line." });
    expect(chunks[1]).toMatchObject({
      headerPath: "Title",
      text: "Title\n\nBody.",
    });
  });

  it("drops YAML front matter", () => {
    const content = "---\ntitle: X\ntags: [a]\n---\n# Head\n\nText here.";
    const chunks = chunkMarkdown(content);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].headerPath).toBe("Head");
    expect(content.slice(chunks[0].start, chunks[0].end)).toBe("Text here.");
  });

  it("does not treat a thematic break later in the file as front matter", () => {
    const content = "Para one.\n\n---\n\nPara two.";
    expect(bodies(content).join("|")).toContain("Para one.");
  });

  it("builds breadcrumbs by heading level", () => {
    const content = [
      "# A",
      "a text",
      "## B",
      "b text",
      "### C",
      "c text",
      "## D",
      "d text",
      "# E ##",
      "e text",
    ].join("\n");
    expect(chunkMarkdown(content).map((c) => c.headerPath)).toEqual([
      "A",
      "A > B",
      "A > B > C",
      "A > D",
      "E",
    ]);
  });

  it("gives offsets into the original content (CRLF, non-ASCII)", () => {
    const content = "# Café ☕\r\n\r\nPremière ligne 🚀.\r\n\r\nDeuxième.\r\n";
    const chunks = chunkMarkdown(content);
    expect(chunks).toHaveLength(1);
    expect(content.slice(chunks[0].start, chunks[0].end)).toBe(
      "Première ligne 🚀.\r\n\r\nDeuxième.",
    );
    expect(chunks[0].text.startsWith("Café ☕\n\n")).toBe(true);
  });

  it("packs paragraphs up to 1000 characters", () => {
    const para = "x".repeat(300);
    const content = `# S\n\n${[para, para, para, para, para].join("\n\n")}`;
    const chunks = chunkMarkdown(content);
    expect(chunks).toHaveLength(2);
    expect(bodies(content)[0]).toBe([para, para, para].join("\n\n"));
    expect(bodies(content)[1]).toBe([para, para].join("\n\n"));
    for (const c of chunks) expect(c.end - c.start).toBeLessThanOrEqual(1000);
  });

  it("hard-splits a paragraph over the cap", () => {
    const content = "y".repeat(2500);
    const chunks = chunkMarkdown(content);
    expect(chunks.map((c) => c.end - c.start)).toEqual([1000, 1000, 500]);
    expect(bodies(content).join("")).toBe(content);
  });

  it("keeps a fenced code block whole, including its blank lines and # lines", () => {
    const code = "```py\n# not a heading\n\nprint(1)\n\nprint(2)\n```";
    const content = `# Code\n\nBefore.\n\n${code}\n\nAfter.`;
    const chunks = chunkMarkdown(content);
    expect(chunks.every((c) => c.headerPath === "Code")).toBe(true);
    expect(bodies(content).join("\n\n")).toContain(code);
    expect(bodies(content).some((b) => b.includes(code))).toBe(true);
  });

  it("starts a new chunk rather than splitting a fence that does not fit", () => {
    const text = "t".repeat(700);
    const code = "~~~\n" + "line\n\n".repeat(50) + "~~~";
    const content = `${text}\n\n${code}`;
    expect(bodies(content)).toEqual([text, code]);
  });

  it("hard-splits a fence that alone exceeds the cap", () => {
    const code = "```\n" + "0123456789\n".repeat(150) + "```";
    const chunks = chunkMarkdown(code);
    expect(chunks.length).toBeGreaterThan(1);
    expect(bodies(code).join("")).toBe(code);
    for (const c of chunks) expect(c.end - c.start).toBeLessThanOrEqual(1000);
  });

  it("skips heading-only sections", () => {
    const content = "# Empty\n\n## Also empty\n\n## Full\n\nText.";
    expect(chunkMarkdown(content).map((c) => c.headerPath)).toEqual([
      "Empty > Full",
    ]);
  });
});
