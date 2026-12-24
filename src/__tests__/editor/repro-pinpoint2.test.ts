/** @jest-environment jsdom */
/**
 * Regression test for the silent code-block drop bug.
 *
 * BUG: When a fenced code block lives inside a list item that uses a wide
 * marker (`1.  ` = 4 chars), @tiptap/markdown strips the list indentation from
 * child tokens but leaves 2 leading spaces on `token.raw`
 * (e.g. `"  ```bash\n  git...\n"`).
 * The base CodeBlock.parseMarkdown checks `token.raw.startsWith("```")` —
 * this returns false for the space-prefixed string, so the handler returns []
 * and the code block is silently dropped.
 *
 * FIX: CodeBlockWithUi.parseMarkdown trims token.raw before the check.
 * The patched extension below mirrors that exact fix.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import CodeBlock from "@tiptap/extension-code-block";
import { Markdown } from "@tiptap/markdown";

/** CodeBlock with the trimStart fix applied (mirrors CodeBlockWithUi.parseMarkdown). */
const PatchedCodeBlock = CodeBlock.extend({
  parseMarkdown: (token: any, helpers: any) => {
    const trimmedRaw: string = (token.raw ?? "").trimStart();
    if (
      !trimmedRaw.startsWith("```") &&
      !trimmedRaw.startsWith("~~~") &&
      token.codeBlockStyle !== "indented"
    ) {
      return [];
    }
    return helpers.createNode(
      "codeBlock",
      { language: token.lang ?? null },
      token.text ? [helpers.createTextNode(token.text)] : [],
    );
  },
} as any);

function makeEditor(usePatch = false) {
  return new Editor({
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      usePatch ? PatchedCodeBlock : CodeBlock,
      Markdown,
    ],
    content: "",
  });
}

function findCodeBlocks(node: any): any[] {
  const found: any[] = [];
  if (node.type === "codeBlock") found.push(node);
  (node.content || []).forEach((child: any) =>
    found.push(...findCodeBlocks(child)),
  );
  return found;
}

// Minimal reproduction: 4-space-indented fence (1.  marker) with a "code" label before it.
// This is exactly the structure produced when pasting from an MS Learn page.
const FOUR_SPACE_INDENTED = [
  "1.  Run this command:",
  "    ",
  "    code",
  "    ",
  "    ```bash",
  "     git --version",
  "    ",
  "    ```",
].join("\n");

describe("Regression: code block inside 4-space-indented list item", () => {
  it("BEFORE FIX (baseline): unpatched CodeBlock silently drops code block", () => {
    const editor = makeEditor(false);
    editor.commands.insertContent(FOUR_SPACE_INDENTED, {
      contentType: "markdown",
    });
    const codeBlocks = findCodeBlocks(editor.getJSON());
    editor.destroy();
    // Documents the pre-fix behaviour — this WILL be 0
    expect(codeBlocks.length).toBe(0);
  });

  it("AFTER FIX: patched parseMarkdown (trimStart) preserves the code block", () => {
    const editor = makeEditor(true);
    editor.commands.insertContent(FOUR_SPACE_INDENTED, {
      contentType: "markdown",
    });
    const json = editor.getJSON();
    const codeBlocks = findCodeBlocks(json);
    editor.destroy();

    expect(codeBlocks.length).toBe(1);
    expect(codeBlocks[0].attrs?.language).toBe("bash");
    expect(codeBlocks[0].content?.[0]?.text).toContain("git --version");
  });

  it("3-space list still works with patched extension", () => {
    const editor = makeEditor(true);
    const threeSpace = "1. Run:\n\n   ```bash\n   git --version\n   ```\n";
    editor.commands.insertContent(threeSpace, { contentType: "markdown" });
    const codeBlocks = findCodeBlocks(editor.getJSON());
    editor.destroy();
    expect(codeBlocks.length).toBe(1);
  });
});
