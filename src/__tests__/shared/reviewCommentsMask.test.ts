import { maskMarkdownCode, maskedLines } from "../../shared/markdownCode";
import { maskObsidianComments } from "../../shared/reviewComments";

describe("maskMarkdownCode obsidianComments option", () => {
  it("blanks comment and code content while keeping line structure", () => {
    const content = [
      "before %% A: [[link]] #tag # Heading %% after",
      "```js",
      "const x = '%% keep %%';",
      "```",
      "inline `%% code %%` stays",
    ].join("\n");
    const masked = maskMarkdownCode(content, { obsidianComments: true });
    expect(masked.length).toBe(content.length);
    expect(masked.split("\n")).toHaveLength(content.split("\n").length);
    expect(masked).not.toMatch(/\[\[link\]\]|#tag|# Heading/);
    expect(masked).toContain("before");
    expect(masked).toContain("after");
    // Code is blanked too (by maskMarkdownCode's code pass), with same length.
    expect(masked).not.toContain("keep");
    expect(masked).not.toContain("code");
  });

  it("maskObsidianComments leaves code fences and inline code untouched", () => {
    const content = [
      "before %% A: [[link]] #tag %% after",
      "```js",
      "const x = '%% keep %%';",
      "```",
      "inline `%% code %%` stays",
    ].join("\n");
    const masked = maskObsidianComments(content);
    expect(masked.length).toBe(content.length);
    expect(masked).not.toContain("[[link]]");
    expect(masked).not.toContain("#tag");
    expect(masked).toContain("const x = '%% keep %%';");
    expect(masked).toContain("`%% code %%`");
  });

  it("maskedLines returns matching indices", () => {
    const lines = maskedLines("a %% A: secret %% b\nnext", {
      obsidianComments: true,
    });
    expect(lines).toHaveLength(2);
    expect(lines[0].line).toContain("secret");
    expect(lines[0].scan).not.toContain("secret");
    expect(lines[0].scan).toContain("a");
    expect(lines[1].scan).toBe("next");
  });
});
