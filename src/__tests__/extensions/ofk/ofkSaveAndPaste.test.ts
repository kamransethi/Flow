/** @jest-environment jsdom */

/**
 * Spec 168 T017: an untouched ```ofk block saves byte for byte through the
 * production load/save path (ADR 0005 splice), and pasted HTML code blocks
 * marked as ofk become the `ofk` node.
 */

import { DOMParser as PMDOMParser } from "@tiptap/pm/model";
import { makeLoadedEditor, replaceWord } from "../../helpers/sourceMapEditor";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";

const FIXTURE = [
  "# Architecture",
  "",
  "Intro paragraph.",
  "",
  '```ofk  view="Main \\"x\\""  future-flag',
  "flowchart",
  "  api   -> db   : reads",
  "\tworker -> api",
  "",
  "  # trailing comment   ",
  "```",
  "",
  "Edit target paragraph.",
  "",
].join("\n");

describe("ofk save fidelity", () => {
  it("saves an untouched document unchanged", () => {
    expect(makeLoadedEditor(FIXTURE).save()).toBe(FIXTURE);
  });

  it("keeps the ofk block bytes when another block is edited", () => {
    const fx = makeLoadedEditor(FIXTURE);
    fx.edit((doc) => replaceWord(doc, "target", "goal"));
    expect(fx.save()).toBe(FIXTURE.replace("target", "goal"));
  });

  it("parses the fence as the ofk node", () => {
    const fx = makeLoadedEditor(FIXTURE);
    const types = (
      fx.editor.getJSON() as { content?: { type: string }[] }
    ).content?.map((n) => n.type);
    expect(types).toContain("ofk");
  });
});

describe("ofk HTML paste", () => {
  const parse = (html: string) => {
    const { schema } = productionMarkdownPipeline();
    const host = document.createElement("div");
    host.innerHTML = html;
    return PMDOMParser.fromSchema(schema).parse(host).firstChild;
  };

  it('reads <pre data-language="ofk"> with its view', () => {
    const node = parse(
      '<pre data-language="ofk" data-view="Main"><code>a -&gt; b</code></pre>',
    );
    expect(node?.type.name).toBe("ofk");
    expect(node?.attrs.view).toBe("Main");
    expect(node?.textContent).toBe("a -> b");
  });

  it('reads <pre><code class="language-ofk">', () => {
    const node = parse(
      '<pre><code class="language-ofk">a -&gt; b\nb -&gt; c</code></pre>',
    );
    expect(node?.type.name).toBe("ofk");
    expect(node?.textContent).toBe("a -> b\nb -> c");
  });

  it("leaves other code blocks alone", () => {
    const node = parse('<pre><code class="language-js">a()</code></pre>');
    expect(node?.type.name).not.toBe("ofk");
  });
});
