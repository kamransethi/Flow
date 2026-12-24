/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as yaml from "js-yaml";
import { addTag } from "../../../core/graph/writeTools";

function frontmatter(file: string): Record<string, unknown> {
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!m) throw new Error("no frontmatter");
  return yaml.load(m[1]) as Record<string, unknown>;
}

describe("addTag", () => {
  let ws: string;
  let file: string;

  beforeEach(() => {
    ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-addtag-"));
    file = path.join(ws, "note.md");
  });

  afterEach(() => fs.rmSync(ws, { recursive: true, force: true }));

  it("keeps an inline trailing comment and adds a valid quoted tag", () => {
    fs.writeFileSync(
      file,
      "---\ntitle: Note\ntags: [docs, howto] # team\n---\nBody\n",
    );
    addTag(ws, { file: "note.md", tag: "needs:review" });
    const text = fs.readFileSync(file, "utf8");
    expect(text).toContain("# team");
    expect(frontmatter(file).tags).toEqual(["docs", "howto", "needs:review"]);
  });

  it("rewrites a block list as a valid inline list", () => {
    fs.writeFileSync(file, "---\ntags:\n  - one\n  - two\n---\nBody\n");
    addTag(ws, { file: "note.md", tag: "three" });
    expect(frontmatter(file).tags).toEqual(["one", "two", "three"]);
  });

  it("quotes tags containing YAML-sensitive characters", () => {
    fs.writeFileSync(file, "---\ntags: [a]\n---\nBody\n");
    addTag(ws, { file: "note.md", tag: "x]y,z" });
    expect(frontmatter(file).tags).toEqual(["a", "x]y,z"]);
  });

  it("refuses corrupted tags YAML instead of writing more", () => {
    fs.writeFileSync(file, "---\ntags: [unclosed\n---\nBody\n");
    const before = fs.readFileSync(file, "utf8");
    expect(() => addTag(ws, { file: "note.md", tag: "x" })).toThrow();
    expect(fs.readFileSync(file, "utf8")).toBe(before);
  });

  it("treats existing frontmatter and inline tags case-insensitively", () => {
    fs.writeFileSync(file, "---\ntags: [Alpha]\n---\nBody\n");
    const before = fs.readFileSync(file, "utf8");
    expect(addTag(ws, { file: "note.md", tag: "alpha" }).summary).toMatch(
      /already has tag/,
    );
    expect(fs.readFileSync(file, "utf8")).toBe(before);

    fs.writeFileSync(file, "# Note\n\nHas #inline-tag here.\n");
    const inlineBefore = fs.readFileSync(file, "utf8");
    expect(addTag(ws, { file: "note.md", tag: "INLINE-TAG" }).summary).toMatch(
      /already has tag/,
    );
    expect(fs.readFileSync(file, "utf8")).toBe(inlineBefore);

    fs.writeFileSync(file, "# Note\n\n```\n#code-tag\n```\n");
    addTag(ws, { file: "note.md", tag: "code-tag" });
    expect(frontmatter(file).tags).toEqual(["code-tag"]);
  });

  it("quotes a special tag when creating frontmatter", () => {
    fs.writeFileSync(file, "# Note\n");
    addTag(ws, { file: "note.md", tag: "needs:review" });
    expect(frontmatter(file).tags).toEqual(["needs:review"]);
  });

  it("keeps the UTF-8 BOM and edits existing frontmatter in place", () => {
    fs.writeFileSync(file, "\uFEFF---\ntitle: Note\ntags: [orig]\n---\nBody\n");
    addTag(ws, { file: "note.md", tag: "extra" });
    const text = fs.readFileSync(file, "utf8");
    expect(text.startsWith("\uFEFF---\n")).toBe(true);
    expect(text.split("\uFEFF")).toHaveLength(2);
    expect(text.slice(1).match(/^---$/gm)).toHaveLength(2);
    expect(frontmatter(file)).toMatchObject({
      title: "Note",
      tags: ["orig", "extra"],
    });
  });
});
