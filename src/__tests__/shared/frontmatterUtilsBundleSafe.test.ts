import * as fs from "fs";
import * as path from "path";
import { editFrontmatterField } from "../../shared/frontmatterUtils";

describe("frontmatterUtils is safe to bundle into the webview", () => {
  it("imports no Node built-in modules (the webview has none)", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "../../shared/frontmatterUtils.ts"),
      "utf-8",
    );
    const nodeBuiltins =
      /from\s+["'](?:node:)?(?:util|fs|path|os|crypto|child_process|stream|buffer)["']/;
    expect(source).not.toMatch(nodeBuiltins);
  });

  it("edits one key and keeps dates, nested lists and mappings intact", () => {
    const doc = [
      "---",
      "created: 2026-11-03",
      "tags:",
      "  - a",
      "  - [b, c]",
      "meta:",
      "  owner: flow",
      "  nested: {x: 1}",
      "---",
      "",
      "# Body",
    ].join("\n");
    const result = editFrontmatterField(doc, "confluence_page_id", "42");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.content).toContain("created: 2026-11-03");
      expect(result.content).toContain("  nested: {x: 1}");
      expect(result.content).toContain("confluence_page_id");
    }
  });
});
