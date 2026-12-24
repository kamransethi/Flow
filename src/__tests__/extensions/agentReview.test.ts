/** @jest-environment jsdom */

/**
 * Spec 142, AC 3, 4, 14, 17: review decorations on a real Editor in jsdom.
 */

import type { Editor } from "@tiptap/core";
import { buildPanelsTestEditor } from "./panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../webview/core/editorExtensions";
import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import { buildReviewDecorations } from "../../webview/extensions/agentReview";
import {
  parseReviewDoc,
  pendingItems,
  startReviewTr,
} from "../../webview/core/agentReviewModel";

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
  document.body.innerHTML = "";
});

function mount(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = buildPanelsTestEditor(["agentReview"], { element });
  return editor;
}

/** Load `snapshot`, apply `next` like an external write, start the review. */
function review(snapshot: string, next: string): Editor {
  const e = editor ?? mount();
  setMarkdownContentWithoutHistory(e, snapshot);
  const snap = parseReviewDoc(e, snapshot);
  setMarkdownContentWithoutHistory(e, next);
  if (!snap) throw new Error("snapshot did not parse");
  e.view.dispatch(startReviewTr(e.state, snap));
  return e;
}

function key(
  e: Editor,
  k: string,
  mods: Partial<KeyboardEventInit> = {},
): boolean {
  const event = new KeyboardEvent("keydown", { key: k, ...mods });
  return e.view.someProp("handleKeyDown", (f) => f(e.view, event)) ?? false;
}

/** Text of the focused block without the inline removed-word widgets. */
function focusedText(e: Editor): string | undefined {
  const el = e.view.dom.querySelector(".agent-review-block.is-focused");
  if (!el) return undefined;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(".agent-review-del").forEach((d) => d.remove());
  return copy.textContent ?? "";
}

const SNAP = "# Notes\n\nGraph opens fast.\n\nKeep this.\n\nOld line.\n";
const NEXT =
  "# Notes\n\nGraph opens 3x faster.\n\nKeep this.\n\nNew paragraph.\n\nOld line.\n";

describe("agent review decorations (AC 3)", () => {
  it("decorates changed and added blocks and leaves unchanged ones alone", () => {
    const e = review(SNAP, NEXT);
    const root = e.view.dom;
    const changed = root.querySelectorAll(".agent-review-changed");
    const added = root.querySelectorAll(".agent-review-added");
    expect(changed).toHaveLength(1);
    expect(changed[0].textContent).toContain("3x faster");
    expect(added).toHaveLength(1);
    expect(added[0].textContent).toContain("New paragraph.");
    const decorated = [...root.querySelectorAll(".agent-review-block")].map(
      (el) => el.textContent ?? "",
    );
    expect(decorated.some((t) => t.includes("Keep this."))).toBe(false);
    expect(decorated.some((t) => t.includes("Notes"))).toBe(false);
  });

  it("shows a removed block as a ghost line with the snapshot text", () => {
    const e = review("A one.\n\nB two.\n\nC three.\n", "A one.\n\nC three.\n");
    const ghost = e.view.dom.querySelector(
      '[data-testid="agent-review-removed"]',
    );
    expect(ghost?.textContent).toContain("B two.");
    expect(pendingItems(e.state).map((i) => i.kind)).toEqual(["removed"]);
  });

  it("marks inserted words and shows removed words inline in a changed block", () => {
    const e = review(
      "Graph opens fast today.\n",
      "Graph opens 3x faster today.\n",
    );
    const ins = [...e.view.dom.querySelectorAll(".agent-review-ins")]
      .map((x) => x.textContent)
      .join("");
    const del = [...e.view.dom.querySelectorAll(".agent-review-del")]
      .map((x) => x.textContent)
      .join("");
    expect(ins).toContain("3x");
    expect(del).toContain("fast");
  });

  it("identical content yields no items and no decoration", () => {
    const e = review(SNAP, SNAP);
    expect(pendingItems(e.state)).toHaveLength(0);
    expect(e.view.dom.querySelector(".agent-review-block")).toBeNull();
  });

  it("a moved paragraph is removed plus added, not changed", () => {
    const e = review(
      "Alpha paragraph.\n\nBeta paragraph.\n\nGamma paragraph.\n",
      "Beta paragraph.\n\nGamma paragraph.\n\nAlpha paragraph.\n",
    );
    expect(
      pendingItems(e.state)
        .map((i) => i.kind)
        .sort(),
    ).toEqual(["added", "removed"]);
  });
});

describe("decorations never reach the Markdown (AC 4)", () => {
  it("serialising a decorated document equals serialising it undecorated", () => {
    const e = review(SNAP, NEXT);
    expect(buildReviewDecorations(e.state).find().length).toBeGreaterThan(0);
    const decorated = getEditorMarkdownForSync(e);
    const plain = mount();
    setMarkdownContentWithoutHistory(plain, NEXT);
    expect(decorated).toBe(getEditorMarkdownForSync(plain));
    plain.destroy();
    expect(decorated).not.toMatch(/agent-review|Accept|Revert/);
  });
});

describe("a newer external write replaces the review (AC 17)", () => {
  it("recomputes against the newest content and drops stale decorations", () => {
    const e = review(SNAP, NEXT);
    expect(pendingItems(e.state)).toHaveLength(2);
    // Second write: snapshot is what the editor showed (NEXT).
    const snap = parseReviewDoc(e, NEXT);
    const third = NEXT.replace("Keep this.", "Keep that.");
    setMarkdownContentWithoutHistory(e, third);
    if (!snap) throw new Error("no snapshot");
    e.view.dispatch(startReviewTr(e.state, snap));
    const items = pendingItems(e.state);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("changed");
    expect(e.view.dom.querySelectorAll(".agent-review-block")).toHaveLength(1);
    expect(e.view.dom.querySelector(".agent-review-added")).toBeNull();
  });
});

describe("review keys (AC 14)", () => {
  const THREE = ["A1.\n\nB1.\n\nC1.\n", "A2.\n\nB1.\n\nC2.\n\nD2.\n"] as const;

  it("F7 and Shift+F7 move between changes and wrap", () => {
    const e = review(...THREE);
    const items = pendingItems(e.state).sort((a, b) => a.from - b.from);
    expect(items).toHaveLength(3);
    const focused = () => focusedText(e);
    e.commands.setTextSelection(1);
    expect(key(e, "F7")).toBe(true);
    expect(focused()).toBe("C2.");
    key(e, "F7");
    expect(focused()).toBe("D2.");
    key(e, "F7");
    expect(focused()).toBe("A2.");
    key(e, "F7", { shiftKey: true });
    expect(focused()).toBe("D2.");
  });

  it("Alt+Enter accepts the focused change and moves to the next", () => {
    const e = review(...THREE);
    e.commands.setTextSelection(e.state.doc.content.size);
    key(e, "F7");
    expect(focusedText(e)).toBe("A2.");
    key(e, "Enter", { altKey: true });
    expect(pendingItems(e.state)).toHaveLength(2);
    expect(focusedText(e)).toBe("C2.");
    expect(getEditorMarkdownForSync(e)).toContain("A2.");
  });

  it("Alt+Backspace reverts the focused change", () => {
    const e = review(...THREE);
    e.commands.setTextSelection(e.state.doc.content.size);
    key(e, "F7");
    key(e, "Backspace", { altKey: true });
    expect(getEditorMarkdownForSync(e)).toMatch(/^A1\./);
    expect(pendingItems(e.state)).toHaveLength(2);
  });

  it("does nothing when no review is open", () => {
    const e = review(SNAP, SNAP);
    expect(key(e, "F7")).toBe(false);
    expect(key(e, "Enter", { altKey: true })).toBe(false);
  });
});

describe("agent review decoration cache", () => {
  it("reuses the decoration set across meta-only transactions", () => {
    const e = review(SNAP, NEXT);
    const state1 = e.state;
    const first = buildReviewDecorations(state1);
    const state2 = state1.apply(state1.tr.setMeta("x", 1));
    expect(buildReviewDecorations(state2)).toBe(first);
  });
});
