/**
 * Spec 158: the HTML outline model. Extraction, grouping, the minimal text
 * splice and the "never touch what wasn't edited" guarantee.
 */
import * as fs from "fs";
import * as path from "path";
import {
  applyTextEdits,
  parseHtmlOutline,
  type ParsedHtmlOutline,
} from "../../editor/htmlOutlineModel";

const DECK = fs.readFileSync(
  path.join(__dirname, "../fixtures/html-outline-deck.html"),
  "utf8",
);

function fieldTexts(parsed: ParsedHtmlOutline): string[] {
  return parsed.segments.map((s) => s.display);
}

function edit(source: string, id: number, after: string): string {
  const parsed = parseHtmlOutline(source);
  const seg = parsed.segments[id];
  const result = applyTextEdits(parsed, [{ id, before: seg.display, after }]);
  if (!result.ok) throw new Error(result.reason);
  let out = source;
  for (const r of [...result.replacements].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, r.start) + r.text + out.slice(r.end);
  }
  return out;
}

describe("parseHtmlOutline — extraction", () => {
  it("offers visible text and skips script, style, template, noscript, textarea and comments", () => {
    const src = `<!doctype html><html><head><title>Page &amp; title</title>
<style>p { color: red }</style><script>var x = "<p>no</p>";</script></head>
<body><!-- hidden --><p>One</p><template><p>tpl</p></template>
<noscript>ns</noscript><textarea>ta</textarea><p>   </p><h2>Two</h2></body></html>`;
    expect(fieldTexts(parseHtmlOutline(src))).toEqual([
      "Page & title",
      "One",
      "Two",
    ]);
  });

  it("collapses whitespace for display and keeps it in <pre>", () => {
    const src = `<p>
      Agents stop
      guessing.
    </p><pre>  a\n    b</pre>`;
    const parsed = parseHtmlOutline(src);
    expect(fieldTexts(parsed)).toEqual(["Agents stop guessing.", "  a\n    b"]);
    expect(parsed.segments[0].multiline).toBe(false);
    expect(parsed.segments[1].multiline).toBe(true);
  });

  it("decodes entities for display", () => {
    const src = `<p>Fish&nbsp;&amp;&nbsp;chips &rsquo;n&#39; &#x2014; &lt;tag&gt;</p>`;
    expect(fieldTexts(parseHtmlOutline(src))).toEqual([
      "Fish\u00a0&\u00a0chips ’n' — <tag>",
    ]);
  });

  it("splits a block with inline markup into runs and names the inline element", () => {
    const src = `<h1>The model is bound, <em>not by trust.</em></h1>`;
    const { outline } = parseHtmlOutline(src);
    const block = outline.groups[0].blocks[0];
    expect(block.label).toBe("Heading 1");
    expect(block.fields.map((f) => [f.text, f.inline ?? ""])).toEqual([
      ["The model is bound,", ""],
      ["not by trust.", "Emphasis"],
    ]);
  });

  it("labels blocks with their first class", () => {
    const src = `<section class="slide"><div class="kicker">Context</div><p class="lede">Lede</p></section>`;
    const labels = parseHtmlOutline(src).outline.groups[0].blocks.map(
      (b) => b.label,
    );
    expect(labels).toEqual(["Text · kicker", "Paragraph · lede"]);
  });

  it("includes SVG text", () => {
    const src = `<svg><text x="1">Label</text><style>.a{}</style></svg>`;
    expect(fieldTexts(parseHtmlOutline(src))).toEqual(["Label"]);
  });
});

describe("parseHtmlOutline — groups", () => {
  it("makes one group per slide, titled by index and heading, with the title in a Document group", () => {
    const src = `<html><head><title>Deck</title></head><body>
<section class="slide"><div class="kicker">K</div><h1>First <em>slide</em></h1></section>
<section class="slide"><p>No heading here</p></section>
<div id="hud">keys</div></body></html>`;
    const { outline } = parseHtmlOutline(src);
    expect(outline.groups.map((g) => [g.kind, g.title, g.anchor])).toEqual([
      ["document", "Document", -1],
      ["slide", "1 · First slide", 0],
      ["slide", "2 · No heading here", 1],
      ["page", "Page text", -1],
    ]);
  });

  it("uses only the outermost section when sections nest", () => {
    const src = `<section><h2>Outer</h2><section><p>Inner</p></section></section>`;
    const { outline } = parseHtmlOutline(src);
    expect(outline.groups).toHaveLength(1);
    expect(outline.groups[0].blocks.map((b) => b.fields[0].text)).toEqual([
      "Outer",
      "Inner",
    ]);
  });

  it("falls back to h1/h2 headings, then to one Page group", () => {
    const byHeading = parseHtmlOutline(
      `<p>Intro</p><h1>A</h1><p>a</p><h2>B</h2><p>b</p>`,
    ).outline.groups.map((g) => g.title);
    expect(byHeading).toEqual(["Page text", "A", "B"]);
    const flat = parseHtmlOutline(`<p>x</p><p>y</p>`).outline.groups;
    expect(flat.map((g) => g.title)).toEqual(["Page"]);
  });

  it("groups the demo deck into one group per slide", () => {
    const { outline } = parseHtmlOutline(DECK);
    const slides = outline.groups.filter((g) => g.kind === "slide");
    expect(slides.length).toBe(
      (DECK.match(/<section class="slide/g) ?? []).length,
    );
    const sixth = DECK.split(/<section class="slide/)[6];
    const h1 = (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(sixth)?.[1] ?? "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    expect(h1).not.toBe("");
    expect(slides[5].title).toBe(`6 · ${h1}`);
    expect(outline.fieldCount).toBeGreaterThan(100);
  });
});

describe("applyTextEdits — minimal splice", () => {
  it("leaves the source unchanged when the text is unchanged", () => {
    const parsed = parseHtmlOutline(DECK);
    const result = applyTextEdits(
      parsed,
      parsed.segments.map((s) => ({
        id: s.id,
        before: s.display,
        after: s.display,
      })),
    );
    expect(result).toEqual({ ok: true, replacements: [] });
  });

  it("changes only the edited characters", () => {
    const src = `<p class="lede">Agents stop guessing what a document connects to.</p>`;
    expect(
      edit(src, 0, "Agents never guess what a document connects to."),
    ).toBe(
      `<p class="lede">Agents never guess what a document connects to.</p>`,
    );
  });

  it("keeps untouched entities and whitespace exactly as written", () => {
    const src = `<p>\n  Fish&nbsp;&amp;&nbsp;chips &rsquo;n\n  peas\n</p>`;
    expect(edit(src, 0, "Fish\u00a0&\u00a0chips ’n beans")).toBe(
      `<p>\n  Fish&nbsp;&amp;&nbsp;chips &rsquo;n\n  beans\n</p>`,
    );
  });

  it("escapes &, <, > and no-break spaces in new text", () => {
    expect(edit(`<p>x</p>`, 0, "a < b && c > d\u00a0e")).toBe(
      `<p>a &lt; b &amp;&amp; c &gt; d&nbsp;e</p>`,
    );
  });

  it("never removes inline markup when a run is edited", () => {
    const src = `<h1>The model is bound, <em>not by trust.</em></h1>`;
    expect(edit(src, 1, "not by hope.")).toBe(
      `<h1>The model is bound, <em>not by hope.</em></h1>`,
    );
  });

  it("turns newlines into spaces outside <pre> and keeps them inside", () => {
    expect(edit(`<p>a</p>`, 0, "one\ntwo")).toBe(`<p>one two</p>`);
    expect(edit(`<pre>a</pre>`, 0, "one\ntwo")).toBe(`<pre>one\ntwo</pre>`);
  });

  it("keeps CRLF line endings and a BOM elsewhere in the file", () => {
    const src = `\ufeff<p>One</p>\r\n<p>Two</p>\r\n`;
    expect(edit(src, 1, "Three")).toBe(`\ufeff<p>One</p>\r\n<p>Three</p>\r\n`);
  });

  it("handles malformed and minified HTML", () => {
    const src = `<div><p>Unclosed<li>item<b>bold</div><p>after`;
    const parsed = parseHtmlOutline(src);
    expect(fieldTexts(parsed)).toEqual(["Unclosed", "item", "bold", "after"]);
    expect(edit(src, 2, "BOLD")).toBe(
      `<div><p>Unclosed<li>item<b>BOLD</div><p>after`,
    );
  });

  it("refuses an edit whose before text no longer matches", () => {
    const src = `<p>One</p>`;
    const parsed = parseHtmlOutline(src);
    const result = applyTextEdits(parsed, [
      { id: 0, before: "Old", after: "New" },
    ]);
    expect(result.ok).toBe(false);
    const missing = applyTextEdits(parsed, [
      { id: 9, before: "One", after: "New" },
    ]);
    expect(missing.ok).toBe(false);
  });

  it("edits every field of the demo deck independently without touching any other byte", () => {
    const parsed = parseHtmlOutline(DECK);
    for (const seg of parsed.segments) {
      const result = applyTextEdits(parsed, [
        { id: seg.id, before: seg.display, after: `${seg.display} X` },
      ]);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.replacements).toHaveLength(1);
      const [r] = result.replacements;
      expect(r.start).toBeGreaterThanOrEqual(seg.start);
      expect(r.end).toBeLessThanOrEqual(seg.end);
      const out = DECK.slice(0, r.start) + r.text + DECK.slice(r.end);
      const reparsed = parseHtmlOutline(out);
      expect(reparsed.segments.length).toBe(parsed.segments.length);
      expect(reparsed.segments[seg.id].display).toBe(`${seg.display} X`);
    }
  });
});
