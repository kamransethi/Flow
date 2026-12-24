/** @jest-environment jsdom */

import type { JSONContent } from "@tiptap/core";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";
import { makeLoadedEditor, replaceWord } from "../../helpers/sourceMapEditor";
import { htmlToMarkdown } from "../../../webview/utils/pasteHandler";

const { markdown } = productionMarkdownPipeline();

function walk(node: JSONContent, visit: (node: JSONContent) => void): void {
  visit(node);
  for (const child of node.content ?? []) walk(child, visit);
}

function findNode(doc: JSONContent, type: string): JSONContent | undefined {
  let found: JSONContent | undefined;
  walk(doc, (node) => {
    if (!found && node.type === type) found = node;
  });
  return found;
}

function texts(doc: JSONContent): string[] {
  const out: string[] = [];
  walk(doc, (node) => {
    if (node.type === "text" && node.text) out.push(node.text);
  });
  return out;
}

describe("table cell markdown escaping", () => {
  it("keeps literal syntax, code backticks and link titles", () => {
    const input = [
      "| A | B |",
      "| --- | --- |",
      "| 2\\*3\\*4 | \\- item |",
      '| ``a`b`` | [Spec](https://example.com "Design doc") |',
    ].join("\n");
    const out = markdown.serialize(markdown.parse(input));
    expect(out).toContain("2\\*3\\*4");
    expect(out).toContain("\\- item");
    expect(out).toContain('"Design doc"');
    const again = markdown.parse(out);
    expect(texts(again)).toEqual(
      expect.arrayContaining(["2*3*4", "- item", "a`b", "Spec"]),
    );
  });

  it("keeps literal section signs in an edited table cell", () => {
    const fx = makeLoadedEditor("| A |\n| --- |\n| §§ 1 |\n\nOld text.\n");
    fx.edit((doc) => replaceWord(doc, "Old", "New"));
    expect(fx.save()).toContain("§§ 1");
  });
});

describe("literal section signs in paragraphs", () => {
  it("do not turn into <br> when another word is edited", () => {
    const fx = makeLoadedEditor("See §§ 4-5.\n\nChange me.\n");
    fx.edit((doc) => replaceWord(doc, "Change", "Move"));
    expect(fx.save()).toContain("See §§ 4-5.");
  });
});

describe("code fences", () => {
  it("uses a longer fence when the code contains triple backticks", () => {
    const input = "````markdown\n```js\nconst a = 1;\n```\n````\n";
    const out = markdown.serialize(markdown.parse(input));
    expect(out).toContain("````markdown");
    expect(markdown.serialize(markdown.parse(out))).toBe(out);
  });

  it("leaves nested fences and code blank lines alone under compression", () => {
    const md =
      "Intro.\n\n````markdown\n```js\na\n\n\n\nb\n```\n````\n\nOutro.\n";
    const fx = makeLoadedEditor(md);
    fx.edit((doc) => replaceWord(doc, "Intro", "Start"));
    const out = fx.save({ trimBlankLines: true });
    expect(out).toContain("a\n\n\n\nb");
    expect(out).toContain("````markdown");
  });
});

describe("raw HTML preservation", () => {
  it("keeps inline HTML tags when editing text in the same block", () => {
    const fx = makeLoadedEditor("An <abbr>HTML</abbr> abbreviation here.\n");
    fx.edit((doc) => replaceWord(doc, "abbreviation", "short form"));
    expect(fx.save()).toContain("<abbr>HTML</abbr>");
    expect(fx.save()).toContain("short form");
  });
});

describe("image attributes", () => {
  it("escapes quotes in alt text when serialized as resized HTML", () => {
    const doc = markdown.parse('![He said "hi"](photo.png)') as JSONContent;
    const image = findNode(doc, "image");
    if (!image) throw new Error("image node missing");
    image.attrs = { ...(image.attrs ?? {}), width: "120", height: "80" };
    const out = markdown.serialize(doc);
    expect(out).toContain('alt="He said &quot;hi&quot;"');
    const imageAgain = findNode(markdown.parse(out) as JSONContent, "image");
    expect(imageAgain?.attrs?.alt).toBe('He said "hi"');
  });
});

describe("link titles", () => {
  it("preserves titles on local note links and regular links", () => {
    const local = markdown.serialize(
      markdown.parse('[Spec](notes/spec.md "Design doc")'),
    );
    expect(local).toContain('[Spec](notes/spec.md "Design doc")');
    const remote = markdown.serialize(
      markdown.parse('[Site](https://example.com "Example")'),
    );
    expect(remote).toContain('[Site](https://example.com "Example")');
  });
});

describe("pasted code cleanup", () => {
  it("keeps blank lines inside a pasted code block", () => {
    const out = htmlToMarkdown("<pre><code>a\n\n\nb</code></pre>");
    expect(out).toContain("a\n\n\nb");
  });
});
