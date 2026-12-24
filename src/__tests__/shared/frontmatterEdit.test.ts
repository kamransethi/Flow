import {
  editFrontmatterField,
  setFrontmatterField,
  FrontmatterParseError,
  parseFrontmatter,
} from "../../shared/frontmatterUtils";

const ID = "confluence_page_id";

function edit(content: string, key = ID, value: unknown = "123"): string {
  const r = editFrontmatterField(content, key, value);
  if (!r.ok) throw new Error(r.reason);
  return r.content;
}

describe("editFrontmatterField", () => {
  const invalid = [
    "---",
    "title: Spec Kit Workflows: Which One Do I Use?",
    "owner: flow",
    "# keep this comment",
    "status: draft",
    "---",
    "",
    "# Heading",
    "",
  ].join("\n");

  it("refuses invalid YAML (unquoted colon) instead of discarding keys", () => {
    const r = editFrontmatterField(invalid, ID, "123");
    expect(r.ok).toBe(false);
    expect(() => setFrontmatterField(invalid, ID, "123")).toThrow(
      FrontmatterParseError,
    );
  });

  it("keeps comments, quoting, order and blank lines on valid YAML", () => {
    const doc =
      "---\ntitle: 'Quoted: yes'\n\n# keep this comment\nowner:   flow\nlist: [a,   b]\n---\n\nBody\n";
    expect(edit(doc)).toBe(
      "---\ntitle: 'Quoted: yes'\n\n# keep this comment\nowner:   flow\nlist: [a,   b]\nconfluence_page_id: '123'\n---\n\nBody\n",
    );
  });

  it("preserves CRLF line endings", () => {
    const doc = "---\r\ntitle: A\r\n# c\r\n---\r\n\r\nBody\r\n";
    const out = edit(doc);
    expect(out).toBe(
      "---\r\ntitle: A\r\n# c\r\nconfluence_page_id: '123'\r\n---\r\n\r\nBody\r\n",
    );
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("replaces only the key's line when present", () => {
    const doc = `---\n# top\n${ID}: "old"\ntitle: T\n---\nBody`;
    expect(edit(doc)).toBe(`---\n# top\n${ID}: '123'\ntitle: T\n---\nBody`);
  });

  it("replaces a multi-line existing value entirely", () => {
    const doc = `---\ntitle: T\n${ID}:\n  - a\n  - b\n\n  - c\nz: 1\n---\nBody`;
    expect(edit(doc)).toBe(`---\ntitle: T\n${ID}: '123'\nz: 1\n---\nBody`);
  });

  it("replaces a block scalar and a same-indent sequence value", () => {
    const doc = `---\n${ID}: |\n  line1\n  line2\nk:\n- x\n---\n`;
    expect(edit(doc)).toBe(`---\n${ID}: '123'\nk:\n- x\n---\n`);
    const doc2 = `---\n${ID}:\n- a\n- b\nk: 1\n---\n`;
    expect(edit(doc2)).toBe(`---\n${ID}: '123'\nk: 1\n---\n`);
  });

  it("keeps a comment line that follows the replaced value", () => {
    const doc = `---\n${ID}: old\n# next\nk: 1\n---\n`;
    expect(edit(doc)).toBe(`---\n${ID}: '123'\n# next\nk: 1\n---\n`);
  });

  it("does not match a longer key or a nested key", () => {
    const doc = `---\nx_${ID}: 1\nparent:\n  ${ID}: nested\n---\n`;
    const out = edit(doc);
    expect(parseFrontmatter(out)).toMatchObject({
      [ID]: "123",
      [`x_${ID}`]: 1,
      parent: { [ID]: "nested" },
    });
    expect(out).toContain(`  ${ID}: nested`);
  });

  it("handles an empty frontmatter block", () => {
    expect(edit("---\n---\nBody")).toBe(`---\n${ID}: '123'\n---\nBody`);
  });

  it("prepends a block when there is no frontmatter, using the file's EOL", () => {
    expect(edit("# H\n")).toBe(`---\n${ID}: '123'\n---\n# H\n`);
    expect(edit("# H\r\ntext\r\n")).toBe(
      `---\r\n${ID}: '123'\r\n---\r\n# H\r\ntext\r\n`,
    );
  });

  it("quotes values that need it", () => {
    const out = edit(
      "---\na: 1\n---\n",
      "confluence_url",
      "https://x/y?a=1: b",
    );
    expect(parseFrontmatter(out).confluence_url).toBe("https://x/y?a=1: b");
  });

  it("refuses a non-mapping frontmatter block", () => {
    expect(editFrontmatterField("---\n- a\n- b\n---\n", ID, "1").ok).toBe(
      false,
    );
  });

  it("refuses duplicate keys", () => {
    expect(editFrontmatterField("---\na: 1\na: 2\n---\n", ID, "1").ok).toBe(
      false,
    );
  });
});
