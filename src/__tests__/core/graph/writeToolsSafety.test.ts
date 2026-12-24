/** @jest-environment node */
import { describe, expect, it, afterEach } from "@jest/globals";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as yaml from "js-yaml";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import { fixBrokenLink, setProperty } from "../../../core/graph/writeTools";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0))
    fs.rmSync(d, { recursive: true, force: true });
});

function workspace(): string {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "flow-write-safety-"));
  dirs.push(ws);
  return ws;
}

function frontmatter(file: string): Record<string, unknown> {
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) throw new Error("no frontmatter");
  return yaml.load(m[1]) as Record<string, unknown>;
}

describe("write tool safety", () => {
  it("validates the fix-link replacement and rejects a no-op replacement", () => {
    const ws = workspace();
    fs.writeFileSync(path.join(ws, "a.md"), "[[old]]\n");
    expect(() =>
      fixBrokenLink(ws, {
        file: "a.md",
        target: "old",
        replacement: "missing",
      }),
    ).toThrow(/does not match an existing/);
    expect(fs.readFileSync(path.join(ws, "a.md"), "utf8")).toBe("[[old]]\n");

    fs.writeFileSync(path.join(ws, "new.md"), "# New\n");
    fixBrokenLink(ws, { file: "a.md", target: "old", replacement: "new" });
    expect(fs.readFileSync(path.join(ws, "a.md"), "utf8")).toBe("[[new]]\n");

    fs.writeFileSync(path.join(ws, "a.md"), "[[new]]\n");
    expect(() =>
      fixBrokenLink(ws, { file: "a.md", target: "new", replacement: "new" }),
    ).toThrow(/already links/);
    expect(() =>
      fixBrokenLink(ws, {
        file: "a.md",
        target: "new",
        replacement: "bad|name",
      }),
    ).toThrow(/must not contain/);
  });

  it("sets YAML-ambiguous values as preserved strings", () => {
    const ws = workspace();
    const file = path.join(ws, "note.md");
    fs.writeFileSync(file, "# Note\n");
    setProperty(ws, { file: "note.md", key: "version", value: "1.0" });
    setProperty(ws, { file: "note.md", key: "flag", value: "false" });
    setProperty(ws, {
      file: "note.md",
      key: "quote",
      value: 'say "hi" now',
    });
    setProperty(ws, { file: "note.md", key: "when", value: "2026-12-20" });
    const fm = frontmatter(file);
    expect(fm.version).toBe("1.0");
    expect(fm.flag).toBe("false");
    expect(fm.quote).toBe('say "hi" now');
    expect(fm.when).toBe("2026-12-20");
    const parsed = parseMarkdownFile(fs.readFileSync(file, "utf8"), "note.md");
    const props = Object.fromEntries(
      parsed.properties.map((p) => [p.key, p.value]),
    );
    expect(props).toMatchObject({
      version: "1.0",
      flag: "false",
      quote: 'say "hi" now',
      when: "2026-12-20",
    });
  });

  it("edits BOM frontmatter in place and reports read-only writes clearly", () => {
    const ws = workspace();
    const file = path.join(ws, "bom.md");
    fs.writeFileSync(file, "\uFEFF---\ntitle: BOM\ntags: [orig]\n---\nBody\n");
    setProperty(ws, { file: "bom.md", key: "status", value: "active" });
    const text = fs.readFileSync(file, "utf8");
    expect(text.startsWith("\uFEFF---\n")).toBe(true);
    expect(text.split("\uFEFF")).toHaveLength(2);
    expect(frontmatter(file)).toMatchObject({
      title: "BOM",
      tags: ["orig"],
      status: "active",
    });

    const ro = path.join(ws, "readonly.md");
    fs.writeFileSync(ro, "# Read only\n");
    fs.chmodSync(ro, 0o444);
    try {
      expect(() =>
        setProperty(ws, { file: "readonly.md", key: "k", value: "v" }),
      ).toThrow(/read-only, locked or permission denied/);
    } finally {
      fs.chmodSync(ro, 0o666);
    }
  });
});
