/**
 * @jest-environment jsdom
 */

import { setupMessageHandler } from "../../../webview/core/messageHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { MessageHandlerDeps } from "../../../webview/core/messageHandler";

function makeDeps(): MessageHandlerDeps {
  return {
    getEditor: () => null,
    isDomReady: () => true,
    vscode: {
      postMessage: jest.fn(),
      getState: jest.fn(),
      setState: jest.fn(),
    },
    applyWebviewSettings: jest.fn(),
    initializeEditor: jest.fn(),
    updateEditorContent: jest.fn(),
    setDocDirty: jest.fn(),
    setFileModifiedTime: jest.fn(),
    setPendingInitialContent: jest.fn(),
    getCompressTables: () => false,
    getTrimBlankLines: () => false,
    getCurrentFrontmatter: () => null,
    getTocPaneController: () => null,
    setPendingNavigationReferences: jest.fn(),
    setPendingNavigationSearchResults: jest.fn(),
    setPendingNavigationStatusMessage: jest.fn(),
    applyNavigationPayloadToPane: jest.fn(),
    addKnownCommit: jest.fn(),
    getKnownCommit: () => undefined,
  };
}

function dispatchNavResult(
  entries: Array<{
    rawHref: string;
    linkType: "wikilink" | "markdown";
    broken: boolean;
  }>,
) {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: {
        type: MessageType.NAVIGATION_CONTEXT_RESULT,
        references: { outgoing: entries, backlinks: [] },
      },
    }),
  );
}

function makeMarkdownLink(href: string): HTMLElement {
  const a = document.createElement("a");
  a.className = "markdown-link";
  a.setAttribute("href", href);
  document.body.appendChild(a);
  return a;
}

function makeWikilinkEl(id: string): HTMLElement {
  const span = document.createElement("span");
  span.setAttribute("data-wikilink", "true");
  span.setAttribute("data-wikilink-id", id);
  document.body.appendChild(span);
  return span;
}

describe("applyBrokenLinkClasses", () => {
  let cleanup: () => void;

  beforeEach(() => {
    document.body.innerHTML = "";
    cleanup = setupMessageHandler(makeDeps());
  });

  afterEach(() => {
    cleanup();
  });

  describe("markdown links", () => {
    it("adds markdown-link-broken when broken:true and href matches rawHref", () => {
      const el = makeMarkdownLink("./notes/missing.md");
      dispatchNavResult([
        { rawHref: "./notes/missing.md", linkType: "markdown", broken: true },
      ]);
      expect(el.classList.contains("markdown-link-broken")).toBe(true);
    });

    it("removes markdown-link-broken when broken:false and href matches rawHref", () => {
      const el = makeMarkdownLink("./notes/exists.md");
      el.classList.add("markdown-link-broken");
      dispatchNavResult([
        { rawHref: "./notes/exists.md", linkType: "markdown", broken: false },
      ]);
      expect(el.classList.contains("markdown-link-broken")).toBe(false);
    });

    it("does not touch links whose href is not in the entries", () => {
      const el = makeMarkdownLink("./other.md");
      el.classList.add("markdown-link-broken");
      dispatchNavResult([
        { rawHref: "./notes/missing.md", linkType: "markdown", broken: true },
      ]);
      expect(el.classList.contains("markdown-link-broken")).toBe(true);
    });

    it("matches by exact href string — no client-side path resolution", () => {
      const el = makeMarkdownLink("notes/missing.md");
      dispatchNavResult([
        { rawHref: "./notes/missing.md", linkType: "markdown", broken: true },
      ]);
      // "./notes/missing.md" != "notes/missing.md" — should not match
      expect(el.classList.contains("markdown-link-broken")).toBe(false);
    });
  });

  describe("wikilink elements", () => {
    it("adds wikilink-broken and sets data-wikilink-state=broken when broken:true", () => {
      const el = makeWikilinkEl("MyNote");
      dispatchNavResult([
        { rawHref: "mynote", linkType: "wikilink", broken: true },
      ]);
      expect(el.classList.contains("wikilink-broken")).toBe(true);
      expect(el.getAttribute("data-wikilink-state")).toBe("broken");
    });

    it("removes wikilink-broken and sets data-wikilink-state=valid when broken:false", () => {
      const el = makeWikilinkEl("MyNote");
      el.classList.add("wikilink-broken");
      dispatchNavResult([
        { rawHref: "mynote", linkType: "wikilink", broken: false },
      ]);
      expect(el.classList.contains("wikilink-broken")).toBe(false);
      expect(el.getAttribute("data-wikilink-state")).toBe("valid");
    });

    it("strips heading anchor before matching (e.g. MyNote#section → mynote)", () => {
      const el = makeWikilinkEl("MyNote#section");
      dispatchNavResult([
        { rawHref: "mynote", linkType: "wikilink", broken: true },
      ]);
      expect(el.classList.contains("wikilink-broken")).toBe(true);
    });

    it("matches path-form wikilinks by basename (e.g. notes/MyNote → mynote)", () => {
      const el = makeWikilinkEl("notes/MyNote");
      dispatchNavResult([
        { rawHref: "mynote", linkType: "wikilink", broken: true },
      ]);
      expect(el.classList.contains("wikilink-broken")).toBe(true);
    });
  });

  describe("mixed entries", () => {
    it("handles multiple entries of both types independently", () => {
      const mdBroken = makeMarkdownLink("./broken.md");
      const mdValid = makeMarkdownLink("./valid.md");
      mdValid.classList.add("markdown-link-broken");
      const wikiBroken = makeWikilinkEl("BrokenNote");
      const wikiValid = makeWikilinkEl("ValidNote");
      wikiValid.classList.add("wikilink-broken");

      dispatchNavResult([
        { rawHref: "./broken.md", linkType: "markdown", broken: true },
        { rawHref: "./valid.md", linkType: "markdown", broken: false },
        { rawHref: "brokennote", linkType: "wikilink", broken: true },
        { rawHref: "validnote", linkType: "wikilink", broken: false },
      ]);

      expect(mdBroken.classList.contains("markdown-link-broken")).toBe(true);
      expect(mdValid.classList.contains("markdown-link-broken")).toBe(false);
      expect(wikiBroken.classList.contains("wikilink-broken")).toBe(true);
      expect(wikiValid.classList.contains("wikilink-broken")).toBe(false);
    });
  });
});
