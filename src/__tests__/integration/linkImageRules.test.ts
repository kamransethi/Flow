/** @jest-environment jsdom */
/**
 * Strict Markdown link rules on the production schema + markdown pipeline:
 * `[text](file)` is always a plain link (also when alone on its line), a
 * standalone `![alt](file)` previews a supported format, unsupported `![]()`
 * renders as a link while saving back as image syntax, and ordinary images
 * stay images.
 */
import { Node as PMNode } from "@tiptap/pm/model";
import { productionMarkdownPipeline } from "../helpers/productionSchema";

const { schema, markdown } = productionMarkdownPipeline();

function parse(md: string): PMNode {
  return PMNode.fromJSON(schema, markdown.parse(md));
}

function save(doc: PMNode): string {
  return markdown.serialize(doc.toJSON() as never).trim();
}

function nodesOfType(doc: PMNode, type: string): PMNode[] {
  const found: PMNode[] = [];
  doc.descendants((node) => {
    if (node.type.name === type) found.push(node);
  });
  return found;
}

function linkMarks(doc: PMNode): Array<{
  text: string;
  href: string;
  linkStyle: unknown;
}> {
  const found: Array<{ text: string; href: string; linkStyle: unknown }> = [];
  doc.descendants((node) => {
    if (!node.isText) return;
    const mark = node.marks.find((m) => m.type.name === "link");
    if (mark) {
      found.push({
        text: node.text ?? "",
        href: String(mark.attrs.href ?? ""),
        linkStyle: mark.attrs.linkStyle,
      });
    }
  });
  return found;
}

describe("strict []() and ![]() link rules", () => {
  it("keeps a standalone [text](file) link as a plain link, never a preview block", () => {
    for (const md of [
      "[Order link](media/order.bpmn)",
      "[Budget](media/budget.csv)",
      "[Brief](media/brief.docx)",
      "[Deck](media/deck.pptx)",
      "[Page](media/page.html)",
    ]) {
      const doc = parse(md);
      expect(nodesOfType(doc, "linkedContent")).toHaveLength(0);
      expect(linkMarks(doc)).toEqual([
        expect.objectContaining({ linkStyle: null }),
      ]);
      expect(save(doc)).toBe(md);
    }
  });

  it("renders a standalone ![alt](file) preview block for every supported format", () => {
    const cases: Array<[string, string]> = [
      ["![Order](media/order.bpmn)", "bpmn"],
      ["![Flow](media/flow.mmd)", "mermaid"],
      ["![Topology](media/net.d2)", "d2"],
      ["![Graph](media/graph.dot)", "dot"],
      ["![Graph](media/graph.gv)", "dot"],
      ["![Board](media/board.excalidraw)", "drawing"],
      ["![Decision](media/decision.dmn)", "dmn"],
      ["![Form](media/form.form)", "form"],
      ["![Platform](media/platform.ofk)", "ofk"],
      ["![Budget](media/budget.xlsx)", "spreadsheet"],
      ["![Budget](media/budget.csv)", "spreadsheet"],
      ["![Metrics](media/metrics.tsv)", "spreadsheet"],
      ["![Brief](media/brief.docx)", "office"],
      ["![Deck](media/deck.pptx)", "office"],
      ["![Brochure](media/brochure.pdf)", "pdf"],
      ["![Review](media/review.html)", "html"],
      ["![Notes](media/notes.htm)", "html"],
      ["![Canvas](media/map.openflow.json)", "openflow"],
    ];
    for (const [md, format] of cases) {
      const doc = parse(md);
      const linked = nodesOfType(doc, "linkedContent");
      expect(linked).toHaveLength(1);
      expect(linked[0].attrs.format).toBe(format);
      expect(linked[0].attrs.mode).toBe("external");
      expect(linked[0].attrs.linkStyle).toBe("image");
      expect(nodesOfType(doc, "image")).toHaveLength(0);
      expect(save(doc)).toBe(md);
    }
  });

  it("shows unsupported ![alt](file) as a link and saves image syntax back", () => {
    const md = "![Archive](media/archive.zip)";
    const doc = parse(md);
    expect(nodesOfType(doc, "linkedContent")).toHaveLength(0);
    expect(nodesOfType(doc, "image")).toHaveLength(0);
    expect(linkMarks(doc)).toEqual([
      {
        text: "Archive",
        href: "media/archive.zip",
        linkStyle: "image",
      },
    ]);
    expect(save(doc)).toBe(md);
  });

  it("degrades ![alt](file) inside a sentence to a link", () => {
    const md = "See ![Brochure](media/brochure.pdf) here";
    const doc = parse(md);
    expect(nodesOfType(doc, "linkedContent")).toHaveLength(0);
    expect(nodesOfType(doc, "image")).toHaveLength(0);
    expect(linkMarks(doc)).toEqual([
      {
        text: "Brochure",
        href: "media/brochure.pdf",
        linkStyle: "image",
      },
    ]);
    expect(save(doc)).toBe(md);
  });

  it("previews image links carrying a query or fragment", () => {
    const fragment = "![Brochure](media/brochure.pdf#page=2)";
    const fragmentDoc = parse(fragment);
    expect(nodesOfType(fragmentDoc, "linkedContent")).toHaveLength(1);
    expect(save(fragmentDoc)).toBe(fragment);
  });

  it("does not claim fenced code blocks whose language matches a document format", () => {
    for (const lang of ["html", "pdf", "office", "openflow"]) {
      const md = `\`\`\`${lang}\n<div>hello</div>\n\`\`\``;
      const doc = parse(md);
      expect(nodesOfType(doc, "linkedContent")).toHaveLength(0);
      expect(nodesOfType(doc, "codeBlock")).toHaveLength(1);
      expect(save(doc)).toBe(md);
    }
  });

  it("keeps ordinary images as images", () => {
    for (const md of [
      "![Photo](media/photo.png)",
      "![Shot](media/shot.jpg)",
      "![Vector](media/vector.svg)",
      "![Context](media/system.drawio.svg)",
    ]) {
      const doc = parse(md);
      expect(nodesOfType(doc, "image")).toHaveLength(1);
      expect(nodesOfType(doc, "linkedContent")).toHaveLength(0);
      expect(save(doc)).toBe(md);
    }
  });
});
