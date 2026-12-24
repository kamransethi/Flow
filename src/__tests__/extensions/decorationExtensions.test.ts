/**
 * Regression coverage for extensions migrated to TipTap's decoration manager.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { HashtagDecoration } from "../../webview/extensions/HashtagDecoration";
import { BlockGapIndicator } from "../../webview/extensions/blockGapIndicator";

describe("decoration manager extensions", () => {
  let editor: Editor;

  afterEach(() => editor?.destroy());

  it("highlights eligible hashtags without decorating code or links", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    editor = new Editor({
      element,
      extensions: [StarterKit, HashtagDecoration],
      content:
        '<p>#visible <code>#code</code> <a href="https://example.com">#link</a></p>',
    });

    const hashtags = element.querySelectorAll(".hashtag");

    expect(hashtags).toHaveLength(1);
    expect(hashtags[0].getAttribute("data-hashtag")).toBe("visible");
  });

  it("renders an insertion widget between adjacent block nodes", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    editor = new Editor({
      element,
      extensions: [StarterKit, BlockGapIndicator],
      content: "<pre><code>one</code></pre><pre><code>two</code></pre>",
    });

    expect(element.querySelector(".block-gap-indicator")).not.toBeNull();
  });

  it("renders the gap overlay with a codicon and inserts a paragraph on mousedown", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    editor = new Editor({
      element,
      extensions: [StarterKit, BlockGapIndicator],
      content: "<pre><code>one</code></pre><pre><code>two</code></pre>",
    });

    const indicator = element.querySelector(".block-gap-indicator");
    expect(indicator?.getAttribute("role")).toBe("button");
    expect(
      indicator?.querySelector(".block-gap-hit .block-gap-plus .codicon-add"),
    ).not.toBeNull();
    // No text "+" glyph — the codicon is the only affordance.
    expect(indicator?.textContent).toBe("");

    indicator
      ?.querySelector(".block-gap-hit")
      ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

    const names: string[] = [];
    editor.state.doc.forEach((n) => names.push(n.type.name));
    // (StarterKit's trailing-node plugin may append a final paragraph.)
    expect(names.slice(0, 3)).toEqual(["codeBlock", "paragraph", "codeBlock"]);
  });
});
