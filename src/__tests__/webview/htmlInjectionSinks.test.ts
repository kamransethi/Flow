/** @jest-environment jsdom */
/**
 * Regression tests for values that reached innerHTML / raw HTML unescaped.
 * The webview CSP blocks script execution, but injected markup could still
 * spoof UI or load remote images (tracking pixels) via `img-src https:`.
 */
import { renderCellContent } from "../../webview/utils/tableMarkdownSerializer";
import { highlightSnippet } from "../../webview/utils/searchSnippet";
import { showMissingFileState } from "../../webview/extensions/LinkedContentNode";
import { createEmbedCard } from "../../webview/core/uiDomEmbedCard";

function cellWithColor(color: string) {
  return {
    type: "tableCell",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "hi",
            marks: [{ type: "textStyle", attrs: { color } }],
          },
        ],
      },
    ],
  };
}

describe("table cell textStyle color", () => {
  // Bug: the color attr was interpolated verbatim into
  // `<span style="color: ${color}">`, so a crafted value in a document could
  // close the attribute and inject markup into the saved markdown.
  it("drops a color value that is not a plain CSS color", () => {
    const md = renderCellContent(
      cellWithColor('red"><img src=https://x.example/p.png>'),
      undefined,
    );
    expect(md).not.toContain("<img");
    expect(md).not.toContain("style=");
    expect(md).toContain("hi");
  });

  it("keeps a valid hex color", () => {
    expect(renderCellContent(cellWithColor("#ff0000"), undefined)).toBe(
      '<span style="color: #ff0000">hi</span>',
    );
  });
});

describe("highlightSnippet", () => {
  // Bug: match offsets computed on the raw text were applied to the
  // already-escaped string, so any `&`, `<` or quote before the match moved
  // the highlight onto the wrong characters (and could split an entity).
  it("highlights the right characters when earlier text needs escaping", () => {
    const text = "a & b <c> target end";
    const start = text.indexOf("target");
    expect(highlightSnippet(text, start, start + "target".length)).toBe(
      "a &amp; b &lt;c&gt; <mark>target</mark> end",
    );
  });

  it("escapes markup inside the matched text", () => {
    expect(highlightSnippet("<b>", 0, 3)).toBe("<mark>&lt;b&gt;</mark>");
  });
});

describe("LinkedContentNode preview states", () => {
  // Bug: the block's format and file path (both document content) were
  // interpolated into innerHTML templates.
  it("renders an unknown format name as text", () => {
    const card = createEmbedCard({ type: "drawing", label: "Drawing" });
    card.showError({ message: "Unknown format: <img src=x>" });
    expect(card.root.querySelector("img")).toBeNull();
    expect(card.root.textContent).toContain("Unknown format: <img src=x>");
  });

  it("renders a missing file path as text and keeps Try again", () => {
    const card = createEmbedCard({ type: "bpmn", label: "BPMN" });
    const retry = jest.fn();
    showMissingFileState(card, 'a"><img src=x>.bpmn', retry);
    expect(card.root.querySelector("img")).toBeNull();
    expect(card.root.textContent).toContain('a"><img src=x>.bpmn');
    card.root
      .querySelector<HTMLButtonElement>('[data-action="retry"]')!
      .click();
    expect(retry).toHaveBeenCalled();
  });
});
