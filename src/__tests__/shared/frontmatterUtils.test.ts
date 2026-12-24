import {
  extractFrontmatter,
  mergeFrontmatterFields,
  parseFrontmatter,
  serializeFrontmatter,
  setFrontmatterField,
} from "../../shared/frontmatterUtils";

describe("extractFrontmatter", () => {
  it("extracts yaml block with LF line endings", () => {
    const input = "---\ntitle: Hello\n---\n\nBody text";
    expect(extractFrontmatter(input)).toEqual({
      yaml: "title: Hello",
      body: "\nBody text",
    });
  });

  it("extracts yaml block with CRLF line endings", () => {
    const input = "---\r\ntitle: Hello\r\n---\r\n\r\nBody text";
    expect(extractFrontmatter(input)).toEqual({
      yaml: "title: Hello",
      body: "\r\nBody text",
    });
  });

  it("returns null when no frontmatter", () => {
    expect(extractFrontmatter("# Just a heading")).toBeNull();
  });

  it("returns null when file starts with blank line before ---", () => {
    expect(extractFrontmatter("\n---\ntitle: Hello\n---\n")).toBeNull();
  });
});

describe("parseFrontmatter", () => {
  it("returns empty object when no frontmatter", () => {
    expect(parseFrontmatter("# Hello")).toEqual({});
  });

  it("parses string field", () => {
    const md = "---\ntitle: My Page\n---\n\nbody";
    expect(parseFrontmatter(md)).toMatchObject({ title: "My Page" });
  });

  it("parses numeric confluence_page_id as string-compatible value", () => {
    const md = '---\nconfluence_page_id: "123456"\n---\n';
    expect(parseFrontmatter(md)).toMatchObject({
      confluence_page_id: "123456",
    });
  });
});

describe("setFrontmatterField", () => {
  it("adds field when frontmatter exists but field is absent", () => {
    const md = "---\ntitle: Hello\n---\n\nBody";
    const result = setFrontmatterField(md, "confluence_page_id", "999");
    expect(result).toContain("confluence_page_id: '999'");
    expect(result).toContain("title: Hello");
    expect(result).toContain("Body");
  });

  it("updates field when it already exists", () => {
    const md = '---\nconfluence_page_id: "old"\n---\n\nBody';
    const result = setFrontmatterField(md, "confluence_page_id", "new");
    expect(result).toContain("confluence_page_id: new");
    expect((result.match(/confluence_page_id/g) ?? []).length).toBe(1);
  });

  it("creates frontmatter block when none exists", () => {
    const md = "# Heading\n\nBody";
    const result = setFrontmatterField(md, "confluence_page_id", "42");
    expect(result.startsWith("---\n")).toBe(true);
    expect(result).toContain("confluence_page_id: '42'");
    expect(result).toContain("# Heading");
  });
});

describe("serializeFrontmatter", () => {
  it("produces valid frontmatter block followed by body", () => {
    const result = serializeFrontmatter({ title: "Test" }, "\nBody text");
    expect(result).toBe("---\ntitle: Test\n---\n\nBody text");
  });
});

describe("mergeFrontmatterFields", () => {
  it("writes a fresh block when there is no existing file", () => {
    const result = mergeFrontmatterFields(
      null,
      { title: "T", confluence_page_id: 7 },
      "Body\n",
    );
    expect(result).toBe("---\ntitle: T\nconfluence_page_id: 7\n---\nBody\n");
  });

  it("keeps the existing keys, overwrites the given ones and swaps the body", () => {
    const existing =
      "---\ntitle: Old\ntags:\n  - a\n  - b\nowner: me\n---\nOld body\n";
    const result = mergeFrontmatterFields(
      existing,
      { title: "New", confluence_page_id: 7 },
      "New body\n",
    );
    expect(parseFrontmatter(result)).toEqual({
      title: "New",
      tags: ["a", "b"],
      owner: "me",
      confluence_page_id: 7,
    });
    expect(result.endsWith("---\nNew body\n")).toBe(true);
    expect(result).not.toContain("Old body");
  });

  it("treats an existing file without frontmatter as having no keys", () => {
    const result = mergeFrontmatterFields("# Old\n", { title: "T" }, "New\n");
    expect(result).toBe("---\ntitle: T\n---\nNew\n");
  });

  it("quotes a title that YAML would misread", () => {
    const result = mergeFrontmatterFields(null, { title: "a: b # c" }, "x\n");
    expect(parseFrontmatter(result).title).toBe("a: b # c");
  });
});
