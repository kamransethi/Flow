/** @jest-environment jsdom */

/**
 * `![[doc]]` on its own line renders as a document embed card (content
 * review C-25, §13 decision 1): the target's title, the first part of the
 * note read-only in `.md-prose`, and "Open". Inline `![[doc]]` stays a chip.
 * The Markdown never changes.
 */

import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import {
  WikilinkNode,
  setWikilinkNoteIndex,
  setWikilinkTitleMap,
} from "../../../webview/extensions/WikilinkNode";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../../webview/core/hostMessageRouter";
import {
  onExtensionEvent,
  type ExtensionEventMap,
} from "../../../webview/core/extensionEventBus";
import { EVENT_WIRING } from "../../../webview/core/extensionEventWiring";
import { MessageType } from "../../../shared/messageTypes";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";

const ctx: HostMessageContext = {
  getEditor: () => null,
  vscode: { postMessage: () => {} },
  getCurrentFrontmatter: () => null,
};

let editor: Editor | null = null;
const events: Array<{ name: string; payload: unknown }> = [];
const offs: Array<() => void> = [];

function listen<K extends keyof ExtensionEventMap>(name: K): void {
  offs.push(
    onExtensionEvent(name, (payload) => events.push({ name, payload })),
  );
}

function embed(identifier: string, alias = "") {
  return {
    type: "wikilink",
    attrs: { identifier, alias, embedded: true },
  };
}

function mount(content: JSONContent[]): HTMLElement {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({
    element,
    extensions: [Document, Paragraph, Text, WikilinkNode],
    content: { type: "doc", content },
  });
  return editor.view.dom as HTMLElement;
}

function preview(overrides: Record<string, unknown> = {}): void {
  dispatchHostMessage(
    {
      type: MessageType.LINK_PREVIEW,
      identifier: "alpha",
      linkType: "wikilink",
      excerpt: "Hello **world**",
      broken: false,
      ...overrides,
    },
    ctx,
  );
}

beforeEach(() => {
  events.length = 0;
  listen("wikilink:open");
  listen("wikilink:preview");
  listen("wikilink:create");
  setWikilinkTitleMap(new Map([["alpha", "Alpha Title"]]));
  setWikilinkNoteIndex(["alpha"]);
});

afterEach(() => {
  editor?.destroy();
  editor = null;
  offs.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
  setWikilinkNoteIndex([]);
  setWikilinkTitleMap(new Map());
});

describe("document embed card", () => {
  it("renders a card when the embed is the paragraph's only child", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    const card = dom.querySelector<HTMLElement>(
      '.ui-embed-card[data-embed-type="document"]',
    );
    expect(card).not.toBeNull();
    expect(dom.querySelector(".wikilink-embedded")).toBeNull();
    expect(card!.querySelector(".ui-embed-card-doc-title")?.textContent).toBe(
      "Alpha Title",
    );
    expect(
      card!.querySelector(".ui-embed-card-doc-title .codicon-file"),
    ).not.toBeNull();
    // It asks the host for the target through the existing preview flow.
    expect(events).toContainEqual({
      name: "wikilink:preview",
      payload: { identifier: "alpha", embed: true },
    });
    expect(card!.dataset.state).toBe("loading");
  });

  it("shows the first part of the target read-only as .md-prose", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    preview();
    const card = dom.querySelector<HTMLElement>(".ui-embed-card")!;
    expect(card.dataset.state).toBe("ready");
    const prose = card.querySelector(".md-prose.md-prose-compact");
    expect(prose?.querySelector("strong")?.textContent).toBe("world");
    expect(prose?.getAttribute("contenteditable")).not.toBe("true");
    expect(document.getElementById("wikilink-preview-tooltip")).toBeNull();
  });

  it("escapes raw HTML in the target note", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    preview({ excerpt: 'Hi <img src="https://x.example/p.png">' });
    const prose = dom.querySelector(".ui-embed-card .md-prose")!;
    expect(prose.querySelector("img")).toBeNull();
    expect(prose.textContent).toContain("<img");
  });

  it("shows the empty state when the target has no excerpt", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    preview({ excerpt: "" });
    const card = dom.querySelector<HTMLElement>(".ui-embed-card")!;
    expect(card.dataset.state).toBe("empty");
  });

  it("renders full transclusion markdown and section-missing notices", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    preview({
      excerpt: null,
      embedMarkdown: "Full **body** text",
      targetKind: "note",
      title: "Alpha Title",
    });
    expect(
      dom.querySelector(".ui-embed-card .md-prose strong")?.textContent,
    ).toBe("body");
    dispatchHostMessage(
      {
        type: MessageType.LINK_PREVIEW,
        identifier: "alpha",
        linkType: "wikilink",
        excerpt: null,
        broken: false,
        embedMarkdown: null,
        sectionMissing: true,
        targetKind: "note",
      },
      ctx,
    );
    expect(
      dom.querySelector<HTMLElement>(".ui-embed-card")!.dataset.state,
    ).toBe("empty");
  });

  it("renders embedded images with numeric sizing", () => {
    const dom = mount([
      { type: "paragraph", content: [embed("alpha", "300x200")] },
    ]);
    preview({
      excerpt: null,
      broken: false,
      targetKind: "image",
      mediaUri: "https://webview/pic.png",
      title: "Pic",
      embedMarkdown: null,
    });
    const img = dom.querySelector<HTMLImageElement>(".wikilink-embed-image")!;
    expect(img.getAttribute("src")).toBe("https://webview/pic.png");
    expect(img.style.width).toBe("300px");
    expect(img.style.height).toBe("200px");
  });

  it("ignores previews for other targets and markdown links", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    preview({ identifier: "beta" });
    preview({ linkType: "markdown" });
    expect(
      dom.querySelector<HTMLElement>(".ui-embed-card")!.dataset.state,
    ).toBe("loading");
  });

  it("Open navigates through the wikilink open action", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    const open = dom.querySelector<HTMLButtonElement>(
      '.ui-embed-card-toolbar [data-action="open"]',
    )!;
    expect(open.getAttribute("aria-label")).toBe("Open");
    open.click();
    expect(events).toContainEqual({
      name: "wikilink:open",
      payload: { identifier: "alpha" },
    });
  });

  it("a broken target shows the missing state with Create", () => {
    const dom = mount([{ type: "paragraph", content: [embed("ghost")] }]);
    const card = dom.querySelector<HTMLElement>(".ui-embed-card")!;
    expect(card.dataset.state).toBe("missing");
    expect(card.querySelector(".ui-embed-card-missing-path")?.textContent).toBe(
      "ghost",
    );
    card.querySelector<HTMLButtonElement>('[data-action="create"]')!.click();
    expect(events).toContainEqual({
      name: "wikilink:create",
      payload: { identifier: "ghost" },
    });
  });

  it("Create reaches the host as CREATE_WIKILINK", () => {
    expect(EVENT_WIRING["wikilink:create"]).toBe(MessageType.CREATE_WIKILINK);
    expect(EVENT_WIRING["wikilink:open"]).toBe(MessageType.OPEN_WIKILINK);
  });

  it("a host reply of broken switches to the missing state", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    preview({ broken: true, excerpt: null });
    expect(
      dom.querySelector<HTMLElement>(".ui-embed-card")!.dataset.state,
    ).toBe("missing");
  });

  it("keeps an inline embed as a chip without the emoji", () => {
    const dom = mount([
      {
        type: "paragraph",
        content: [{ type: "text", text: "See " }, embed("alpha")],
      },
    ]);
    expect(dom.querySelector(".ui-embed-card")).toBeNull();
    const chip = dom.querySelector<HTMLElement>(".wikilink-embedded")!;
    expect(chip.textContent).toBe("Alpha Title");
    expect(chip.textContent).not.toContain("\u{1F4CE}");
    expect(chip.querySelector(".codicon-file")).not.toBeNull();
  });

  it("switches between card and chip as text is added or removed", () => {
    const dom = mount([{ type: "paragraph", content: [embed("alpha")] }]);
    expect(dom.querySelector(".ui-embed-card")).not.toBeNull();
    editor!.commands.insertContentAt(1, "See ");
    expect(dom.querySelector(".ui-embed-card")).toBeNull();
    expect(dom.querySelector(".wikilink-embedded")).not.toBeNull();
    editor!.commands.deleteRange({ from: 1, to: 5 });
    expect(dom.querySelector(".ui-embed-card")).not.toBeNull();
  });

  it("a plain [[link]] alone in a paragraph stays a link", () => {
    const dom = mount([
      {
        type: "paragraph",
        content: [{ type: "wikilink", attrs: { identifier: "alpha" } }],
      },
    ]);
    expect(dom.querySelector(".ui-embed-card")).toBeNull();
  });
});

describe("embed Markdown round-trip", () => {
  it.each([
    "![[doc]]",
    "![[doc|label]]",
    "![[folder/doc#Heading]]",
    "See ![[doc]] inline",
  ])("%s is byte-identical", (md) => {
    const { markdown } = productionMarkdownPipeline();
    expect(markdown.serialize(markdown.parse(md)).trim()).toBe(md);
  });
});
