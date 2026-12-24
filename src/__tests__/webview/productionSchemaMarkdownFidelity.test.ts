/** @jest-environment jsdom */

/**
 * Guardrail: every markdown construct a real document can contain must parse
 * into a **schema-valid** ProseMirror document under the *production*
 * extension set, and round-trip back to equivalent markdown.
 *
 * Why this test exists
 * --------------------
 * The editor's schema is narrower than markdown in places, and the failure
 * mode is brutal: TipTap's `insertContentAt` calls `node.check()` and lets
 * ProseMirror's `RangeError` escape into a DOM paste listener, where it is
 * uncaught and tears down the whole webview. On the file-open path the same
 * invalid tree is installed silently and corrupts the document instead.
 *
 * Two such gaps shipped undetected because the tests that covered them built
 * their own *reduced* extension list, which did not reproduce the production
 * schema:
 *
 *   1. image-only paragraph inside a list item → `Invalid content for node
 *      listItem` (our image node is inline, upstream Paragraph unwraps it).
 *   2. `` [`pip` config](url) `` → `Invalid collection of marks for node text:
 *      link,code` (upstream Code sets `excludes: "_"`).
 *
 * A reduced extension list cannot catch this class of bug — the conflict only
 * exists once the real marks and content models are all present together. So
 * this suite builds the schema from `buildEditorExtensions` itself.
 *
 * Add a case here whenever a document shape breaks paste or open.
 */

import { Node as PMNode } from "@tiptap/pm/model";
import { productionMarkdownPipeline } from "../helpers/productionSchema";

/** Markdown shapes taken from real documents that have broken this editor. */
const CASES: Record<string, string> = {
  // ── Regression: the two shapes that crashed paste ──
  "image-only paragraph in an ordered list item": [
    "1.  Click 'Download Windows installer (64-bit)' for your version.",
    "",
    "    ![downloads page](https://example.com/win_installer.png)",
    "",
    "2.  Once downloaded, execute the installer.",
  ].join("\n"),
  "inline code inside a link":
    "See [`pip` config file](https://example.com/x) for details.",
  "inline code inside a link inside a heading":
    "### 3.1 Create a [`pip` config file](https://example.com/x)",
  "bold inline code": "Run **`npm test`** before pushing.",

  // ── Ordinary documentation shapes ──
  "image-only paragraph at top level":
    "Intro.\n\n![shot](https://example.com/a.png)",
  "nested ordered list": "1. one\n   1. one-a\n   2. one-b\n2. two",
  "list item with a heading": "- ## Section title\n- plain item",
  "task list": "- [x] done\n- [ ] pending",
  table: "| a | b |\n| - | - |\n| 1 | 2 |",
  "fenced code block": "```js\nconst a = 1;\n```",
  "code block inside a list item": "1. step\n\n   ```sh\n   npm test\n   ```",
  "blockquote with inline marks":
    "> **bold** and `code` and [link](https://e.com)",
  "link with emphasis": "See [**bold** link](https://example.com/x).",
  "image with a title": '![alt](https://example.com/a.png "the title")',
  autolink: "Visit https://example.com for more.",
  "horizontal rule between paragraphs": "one\n\n---\n\ntwo",
  "heading levels 1-6":
    "# h1\n\n## h2\n\n### h3\n\n#### h4\n\n##### h5\n\n###### h6",
};

describe("production schema — markdown fidelity", () => {
  const { schema, markdown } = productionMarkdownPipeline();

  describe.each(Object.entries(CASES))("%s", (_label, md) => {
    test("parses into a schema-valid document", () => {
      const doc = PMNode.fromJSON(schema, markdown.parse(md));
      // `check()` is exactly what TipTap runs on paste; it throws on both
      // invalid content models and invalid mark sets.
      expect(() => doc.check()).not.toThrow();
    });

    test("round-trips back to markdown without losing its construct", () => {
      const doc = PMNode.fromJSON(schema, markdown.parse(md));
      const out = markdown.serialize(doc.toJSON() as never);

      // Structural markers must survive the round trip.
      const markers: [RegExp, string][] = [
        [/!\[/, "image"],
        [/^\s*\|/m, "table"],
        [/^\s*```/m, "fenced code"],
        [/^#{1,6} /m, "heading"],
        [/^\s*[-*] \[[ x]\]/m, "task item"],
        [/`[^`]+`/, "inline code"],
        [/\]\(/, "link"],
        // Without this marker the "horizontal rule" case passed while the
        // production schema (horizontalRule: false) silently dropped `---`.
        [/^(---|\*\*\*|___)\s*$/m, "horizontal rule"],
      ];
      for (const [pattern, name] of markers) {
        if (pattern.test(md)) {
          expect(out).toMatch(
            new RegExp(pattern.source, pattern.flags.replace("g", "")),
          );
          expect(name).toBeTruthy();
        }
      }
    });
  });

  test("the code mark can combine with other marks", () => {
    // `excludes: "_"` upstream made this impossible and crashed paste.
    expect(schema.marks.code.spec.excludes).toBe("");
  });

  test("listItem accepts a leading heading", () => {
    expect(schema.nodes.listItem.spec.content).toBe(
      "(paragraph | heading) block*",
    );
  });
});
