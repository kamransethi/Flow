/**
 * @jest-environment jsdom
 */

/**
 * Image context menu: entry model (local vs external images, per-OS reveal
 * label, Ask AI submenu, danger Delete last) and the action list the
 * selection bar reuses.
 */

import type { Editor } from "@tiptap/core";
import {
  imageActions,
  imageAskActions,
  imageMenuEntries,
  isExternalImage,
  revealInOsLabel,
} from "../../../webview/features/image/contextMenu";
import { commandLabel } from "../../../webview/core/editorCommands";
import type { ContextMenuEntry } from "../../../webview/core/uiDomContextMenu";
import { setAiState } from "../../../webview/core/aiState";

beforeEach(() => setAiState({ text: false, vision: true }));
afterEach(() => setAiState({ text: false, vision: false }));

const editor = {
  state: { selection: { empty: false, from: 0, to: 1 } },
  chain: jest.fn(),
  commands: { updateAttributes: jest.fn() },
} as unknown as Editor;

function makeImg(src: string): HTMLImageElement {
  const img = document.createElement("img");
  img.setAttribute("src", src);
  img.setAttribute("data-markdown-src", src);
  img.setAttribute("alt", "diagram");
  return img;
}

const labels = (entries: readonly ContextMenuEntry[]) =>
  entries
    .filter((e) => e.type !== "separator")
    .map((e) => (e as { label: string }).label);

describe("revealInOsLabel", () => {
  it.each([
    ["mac", "Show in Finder"],
    ["win", "Show in File Explorer"],
    ["linux", "Show in file manager"],
  ] as const)("is sentence case on %s", (platform, label) => {
    expect(revealInOsLabel(platform)).toBe(label);
  });
});

describe("imageMenuEntries", () => {
  it("offers edit and reveal actions for local images, with the OS label", () => {
    const entries = imageMenuEntries(
      editor,
      makeImg("./a.png"),
      undefined,
      false,
      "win",
    );
    expect(labels(entries)).toEqual(
      expect.arrayContaining([
        "Edit",
        "Rename",
        "Replace…",
        "Revert to original size",
        "Refresh",
        "Reveal",
        "Show in File Explorer",
        "Show in workspace",
      ]),
    );
  });

  it("leaves out edit and reveal actions for external images", () => {
    const entries = imageMenuEntries(
      editor,
      makeImg("https://example.com/a.png"),
      undefined,
      true,
    );
    const all = labels(entries);
    expect(all).not.toContain("Rename");
    expect(all).not.toContain("Show in workspace");
    expect(all).not.toContain("Edit");
  });

  it("has one Ask AI entry whose label comes from the registry", () => {
    const entries = imageMenuEntries(
      editor,
      makeImg("./a.png"),
      undefined,
      false,
    );
    const ask = entries.filter(
      (e) =>
        e.type === "submenu" && e.label === commandLabel("selection.askAi"),
    );
    expect(ask).toHaveLength(1);
    expect(
      entries.filter((e) =>
        /^Ask\b/.test((e as { label?: string }).label ?? ""),
      ),
    ).toHaveLength(1);
    const sub = ask[0];
    if (sub.type !== "submenu") throw new Error("expected a submenu");
    expect(labels(sub.items)).toEqual([
      "Ask a question…",
      "Explain",
      "Extract text",
    ]);
  });

  it("has no Ask AI while vision AI is off, even with text AI on", () => {
    setAiState({ text: true, vision: false });
    const entries = imageMenuEntries(
      editor,
      makeImg("./a.png"),
      undefined,
      false,
    );
    expect(entries.some((e) => e.type === "submenu")).toBe(false);
    expect(
      entries.filter((e) =>
        /^Ask\b/.test((e as { label?: string }).label ?? ""),
      ),
    ).toHaveLength(0);
    expect(entries[entries.length - 1]).toMatchObject({ label: "Delete" });
  });

  it("shows Ask AI on the next open after vision AI is turned on", () => {
    setAiState({ text: false, vision: false });
    const img = makeImg("./a.png");
    expect(
      imageMenuEntries(editor, img, undefined, false).some(
        (e) => e.type === "submenu",
      ),
    ).toBe(false);
    setAiState({ text: false, vision: true });
    expect(
      imageMenuEntries(editor, img, undefined, false).some(
        (e) => e.type === "submenu" && e.id === "image.askAi",
      ),
    ).toBe(true);
  });

  it("ends with a danger Delete", () => {
    const entries = imageMenuEntries(
      editor,
      makeImg("./a.png"),
      undefined,
      false,
    );
    expect(entries[entries.length - 1]).toMatchObject({
      label: "Delete",
      danger: true,
    });
  });
});

describe("imageActions", () => {
  it("lists local actions then ask actions, with Delete last and danger", () => {
    const actions = imageActions(editor, makeImg("./a.png"), undefined, "mac");
    expect(actions.map((a) => a.label)).toEqual([
      "Rename",
      "Replace…",
      "Revert to original size",
      "Refresh",
      "Show in Finder",
      "Show in workspace",
      "Ask a question…",
      "Explain",
      "Extract text",
      "Delete",
    ]);
    expect(actions[actions.length - 1].danger).toBe(true);
  });

  it("drops edit and reveal actions for external images", () => {
    const actions = imageActions(
      editor,
      makeImg("https://x.test/a.png"),
      undefined,
    );
    expect(actions.map((a) => a.label)).toEqual([
      "Ask a question…",
      "Explain",
      "Extract text",
      "Delete",
    ]);
  });
});

describe("imageAskActions", () => {
  it("is empty while vision AI is off, so the selection bar has no ask actions", () => {
    setAiState({ text: true, vision: false });
    expect(imageAskActions(makeImg("./a.png"), undefined)).toEqual([]);
    expect(
      imageActions(editor, makeImg("https://x.test/a.png"), undefined).map(
        (a) => a.label,
      ),
    ).toEqual(["Delete"]);
  });

  it("posts an explain request for the image", () => {
    const postMessage = jest.fn();
    const explain = imageAskActions(makeImg("./a.png"), { postMessage }).find(
      (a) => a.id === "image.explain",
    );
    explain?.run();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ action: "explain", imageAlt: "diagram" }),
    );
  });
});

describe("Image context menu helpers", () => {
  describe("isExternalImage", () => {
    it("returns true for http URLs", () => {
      expect(isExternalImage("http://example.com/img.png")).toBe(true);
    });

    it("returns true for https URLs", () => {
      expect(isExternalImage("https://cdn.example.com/photo.jpg")).toBe(true);
    });

    it("returns true for data URIs", () => {
      expect(isExternalImage("data:image/png;base64,abc123")).toBe(true);
    });

    it("returns false for relative paths", () => {
      expect(isExternalImage("./images/local.png")).toBe(false);
    });

    it("returns false for vscode-resource paths", () => {
      expect(isExternalImage("vscode-resource:/path/to/img.png")).toBe(false);
    });
  });
});
