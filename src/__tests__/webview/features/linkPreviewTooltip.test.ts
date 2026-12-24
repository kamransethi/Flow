/** @jest-environment jsdom */
/**
 * Link / tag preview tooltips — moved out of core/messageHandler.ts into a
 * feature that registers LINK_PREVIEW / TAG_PREVIEW with the host-message
 * router (ADR 0002).
 */
import "../../../webview/features/linkPreviewTooltip";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../../webview/core/hostMessageRouter";
import { MessageType } from "../../../shared/messageTypes";
import {
  setHashtagHover,
  setLinkHover,
  setLinkHoverElement,
} from "../../../webview/core/hoverState";
import {
  setWikilinkNoteIndex,
  setWikilinkTitleMap,
} from "../../../webview/extensions/WikilinkNode";

const rect = { left: 10, top: 10, bottom: 20, right: 60 } as DOMRect;

function makeCtx(): HostMessageContext & { posted: unknown[] } {
  const posted: unknown[] = [];
  return {
    posted,
    getEditor: () => null,
    vscode: { postMessage: (m: unknown) => posted.push(m) },
    getCurrentFrontmatter: () => null,
  };
}

function linkPreview(overrides: Record<string, unknown> = {}) {
  return {
    type: MessageType.LINK_PREVIEW,
    identifier: "alpha",
    linkType: "wikilink",
    excerpt: "Hello **world**",
    broken: false,
    ...overrides,
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  setWikilinkTitleMap(new Map());
});

describe("LINK_PREVIEW tooltip", () => {
  it("shows the note title and rendered excerpt for the hovered link", () => {
    setLinkHover("alpha", rect);
    setWikilinkTitleMap(new Map([["alpha", "Alpha Title"]]));
    dispatchHostMessage(linkPreview(), makeCtx());

    const tip = document.getElementById("wikilink-preview-tooltip")!;
    expect(
      tip.querySelector(".wikilink-preview-tooltip-title")?.textContent,
    ).toBe("Alpha Title");
    expect(
      tip.querySelector(".wikilink-preview-tooltip-body strong")?.textContent,
    ).toBe("world");
  });

  it("strips style tags and event handlers from the rendered excerpt", () => {
    setLinkHover("alpha", rect);
    dispatchHostMessage(
      linkPreview({
        excerpt: '<style>body{display:none}</style><p onclick="x()">safe</p>',
      }),
      makeCtx(),
    );
    const tip = document.getElementById("wikilink-preview-tooltip")!;
    expect(tip.querySelector("style")).toBeNull();
    expect(tip.querySelector("[onclick]")).toBeNull();
    expect(
      tip.querySelector(".wikilink-preview-tooltip-body p")?.textContent,
    ).toBe("safe");
  });

  it("ignores a preview for a link that is no longer hovered", () => {
    setLinkHover("other", rect);
    dispatchHostMessage(linkPreview(), makeCtx());
    expect(document.getElementById("wikilink-preview-tooltip")).toBeNull();
  });

  it("offers Create page for a broken wikilink", () => {
    setLinkHover("alpha", rect);
    const ctx = makeCtx();
    dispatchHostMessage(linkPreview({ broken: true }), ctx);

    const btn = document.querySelector<HTMLButtonElement>(
      ".wikilink-preview-tooltip-create",
    )!;
    btn.click();
    expect(ctx.posted).toContainEqual({
      type: MessageType.CREATE_WIKILINK,
      identifier: "alpha",
    });
  });

  it("offers Fix (not Create page) for a broken markdown link", () => {
    setLinkHover("docs/x.md", rect);
    dispatchHostMessage(
      linkPreview({
        identifier: "docs/x.md",
        linkType: "markdown",
        broken: true,
      }),
      makeCtx(),
    );
    expect(
      document.querySelector(".wikilink-preview-tooltip-fix"),
    ).not.toBeNull();
    expect(
      document.querySelector(".wikilink-preview-tooltip-create"),
    ).toBeNull();
  });

  it("escapes a title from the note index", () => {
    setLinkHover("alpha", rect);
    setWikilinkTitleMap(new Map([["alpha", "<img src=x>"]]));
    dispatchHostMessage(linkPreview(), makeCtx());
    const tip = document.getElementById("wikilink-preview-tooltip")!;
    expect(tip.querySelector("img")).toBeNull();
    expect(tip.textContent).toContain("<img src=x>");
  });
});

describe("TAG_PREVIEW tooltip", () => {
  it("lists the tagged documents and opens one on click", () => {
    setHashtagHover("project", rect);
    const ctx = makeCtx();
    dispatchHostMessage(
      {
        type: MessageType.TAG_PREVIEW,
        tag: "project",
        docs: [{ fsPath: "/ws/a.md", title: "A", identifier: "a" }],
      },
      ctx,
    );

    const link = document.querySelector<HTMLAnchorElement>(
      ".hashtag-preview-tooltip-doc-link",
    )!;
    expect(link.textContent).toBe("A");
    link.click();
    expect(ctx.posted).toContainEqual({
      type: MessageType.OPEN_TAGGED_DOC,
      fsPath: "/ws/a.md",
    });
  });

  it("ignores a preview for a tag that is no longer hovered", () => {
    setHashtagHover("other", rect);
    dispatchHostMessage(
      { type: MessageType.TAG_PREVIEW, tag: "project", docs: [] },
      makeCtx(),
    );
    expect(document.getElementById("hashtag-preview-tooltip")).toBeNull();
  });
});

describe("LINK_PREVIEW tooltip — ambiguous wikilinks", () => {
  afterEach(() => setWikilinkNoteIndex([]));

  it("lists every matching note and rewrites the link to the one picked", () => {
    // A [[readme]] that matches two notes resolves to the nearest; the
    // tooltip says so and offers to make the link explicit.
    setWikilinkNoteIndex(["docs/readme", "api/readme"], "docs/guide.md");
    const anchor = document.createElement("span");
    document.body.appendChild(anchor);
    setLinkHover("readme", rect);
    setLinkHoverElement(anchor);

    const node = {
      type: { name: "wikilink" },
      attrs: {
        identifier: "readme",
        alias: "",
        broken: false,
        embedded: false,
      },
    };
    const tr: { setNodeMarkup: jest.Mock } = { setNodeMarkup: jest.fn() };
    tr.setNodeMarkup.mockReturnValue(tr);
    const setNodeMarkup = tr.setNodeMarkup;
    const dispatch = jest.fn();
    const editor = {
      view: { posAtDOM: () => 7, dispatch },
      state: {
        doc: { nodeAt: (pos: number) => (pos === 7 ? node : null) },
        tr,
      },
    };
    const ctx = { ...makeCtx(), getEditor: () => editor as never };
    dispatchHostMessage(linkPreview({ identifier: "readme" }), ctx);

    const tip = document.getElementById("wikilink-preview-tooltip")!;
    expect(tip.textContent).toContain("Matches 2 notes");
    const picks = [
      ...tip.querySelectorAll<HTMLElement>(".wikilink-preview-tooltip-pick"),
    ];
    expect(picks.map((b) => b.dataset.path)).toEqual([
      "api/readme",
      "docs/readme",
    ]);

    picks[0].click();
    expect(setNodeMarkup).toHaveBeenCalledWith(7, undefined, {
      ...node.attrs,
      identifier: "api/readme",
    });
    expect(dispatch).toHaveBeenCalledWith(tr);
    expect(document.getElementById("wikilink-preview-tooltip")).toBeNull();
  });

  it("shows no candidates for an unambiguous link", () => {
    setWikilinkNoteIndex(["docs/readme"], "docs/guide.md");
    setLinkHover("readme", rect);
    dispatchHostMessage(linkPreview({ identifier: "readme" }), makeCtx());
    const tip = document.getElementById("wikilink-preview-tooltip")!;
    expect(tip.querySelector(".wikilink-preview-tooltip-pick")).toBeNull();
  });
});

describe("LINK_PREVIEW tooltip — section links", () => {
  it("shows the breadcrumb title from the host", () => {
    setLinkHover("other.md#setting", rect);
    dispatchHostMessage(
      linkPreview({
        identifier: "other.md#setting",
        linkType: "markdown",
        title: "Other Doc › Config › Setting",
        excerpt: "Setting body",
      }),
      makeCtx(),
    );
    const tip = document.getElementById("wikilink-preview-tooltip")!;
    expect(
      tip.querySelector(".wikilink-preview-tooltip-title")?.textContent,
    ).toBe("Other Doc › Config › Setting");
    expect(
      tip.querySelector(".wikilink-preview-tooltip-section-missing"),
    ).toBeNull();
  });

  it("notes a missing section above the body, escaping the fragment", () => {
    const id = "other.md#%3Cb%3Ex";
    setLinkHover(id, rect);
    dispatchHostMessage(
      linkPreview({
        identifier: id,
        linkType: "markdown",
        title: "Other Doc",
        excerpt: "Top of doc",
        sectionMissing: true,
      }),
      makeCtx(),
    );
    const note = document.querySelector(
      ".wikilink-preview-tooltip-section-missing",
    )!;
    expect(note.textContent).toBe("Section “<b>x” not found");
    expect(note.querySelector("b")).toBeNull();
    expect(note.nextElementSibling?.className).toContain(
      "wikilink-preview-tooltip-body",
    );
  });
});
