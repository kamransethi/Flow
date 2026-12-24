/** @jest-environment jsdom */

/**
 * Spec 142, AC 6, 7, 8 (save), 13, 16, 17: the review controller with a real
 * Editor and injected bar, save, status and messages.
 */

import type { Editor } from "@tiptap/core";
import { extractFrontmatter } from "../../../shared/frontmatterUtils";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../../webview/core/editorExtensions";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import {
  ALL_REVIEWED_MESSAGE,
  createAgentReviewController,
} from "../../../webview/core/agentReviewController";
import type { AgentReviewBarState } from "../../../webview/core/agentReviewBar";
import {
  getReviewState,
  pendingItems,
} from "../../../webview/core/agentReviewModel";
import {
  acceptChange,
  revertChange,
  useAgents,
  useMine,
} from "../../../webview/extensions/agentReview";

let editor: Editor;

function setup() {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = buildPanelsTestEditor(["agentReview", "undoGrouping"], { element });
  let visible = false;
  const states: AgentReviewBarState[] = [];
  const bar = {
    update: jest.fn((s: AgentReviewBarState) => {
      states.push(s);
      visible = s.count > 0;
    }),
    hide: jest.fn(() => {
      visible = false;
    }),
    isVisible: () => visible,
  };
  const deps = {
    getEditor: () => editor,
    bar,
    save: jest.fn(),
    showStatus: jest.fn(),
    postSnapshot: jest.fn(),
    openDiff: jest.fn(),
    now: () => new Date(2026, 10, 1, 12, 4),
  };
  const controller = createAgentReviewController(deps);
  /** Apply `after` (over `before`) as the queue would: frontmatter stays out of the editor. */
  const externalWrite = (before: string, after: string) => {
    setMarkdownContentWithoutHistory(
      editor,
      extractFrontmatter(after)?.body ?? after,
    );
    controller.onExternalApplied(after, before);
  };
  return { controller, deps, bar, states, externalWrite };
}

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

const last = (states: AgentReviewBarState[]) => states[states.length - 1];

describe("agent review controller", () => {
  it("a no-op update (same content) shows no bar and posts nothing (AC 6)", () => {
    const t = setup();
    setMarkdownContentWithoutHistory(editor, "A.\n");
    t.controller.onExternalApplied("A.\n", "A.\n");
    t.controller.onExternalApplied("A.\n", null);
    expect(t.bar.update).not.toHaveBeenCalled();
    expect(t.deps.postSnapshot).not.toHaveBeenCalled();
  });

  it("a change with no changed blocks shows no bar (AC 6)", () => {
    const t = setup();
    t.externalWrite("---\ntitle: a\n---\nA.\n", "---\ntitle: b\n---\nA.\n");
    expect(last(t.states).count).toBe(0);
    expect(t.bar.isVisible()).toBe(false);
    // The host keeps its last real snapshot.
    expect(t.deps.postSnapshot).not.toHaveBeenCalled();
  });

  it("shows the count, source and time, and sends the snapshot to the host", () => {
    const t = setup();
    t.controller.setAgentName("VS Code Chat");
    t.externalWrite("A.\n\nB.\n", "A2.\n\nB.\n\nC.\n");
    expect(last(t.states)).toMatchObject({
      count: 2,
      source: "VS Code Chat",
      time: "12:04",
      currentIndex: expect.any(Number),
    });
    expect(
      last(t.states).changes?.map((c) => ({
        kind: c.kind,
        summary: c.summary,
      })),
    ).toEqual([
      { kind: "changed", summary: "A2." },
      { kind: "added", summary: "C." },
    ]);
    expect(t.deps.postSnapshot).toHaveBeenCalledWith({
      snapshot: "A.\n\nB.\n",
      agentContent: "A2.\n\nB.\n\nC.\n",
    });
  });

  it("accept counts down; Accept all clears the bar and reports in the status bar (AC 7)", () => {
    const t = setup();
    t.externalWrite("A.\n\nB.\n", "A2.\n\nB2.\n\nC.\n");
    expect(last(t.states).count).toBe(3);
    acceptChange(editor.view, pendingItems(editor.state)[0].id);
    expect(last(t.states).count).toBe(2);
    expect(t.deps.showStatus).not.toHaveBeenCalled();
    t.controller.acceptAll();
    expect(last(t.states).count).toBe(0);
    expect(t.deps.showStatus).toHaveBeenCalledWith(
      `${ALL_REVIEWED_MESSAGE} · 3 accepted · 0 reverted`,
    );
    expect(t.deps.save).not.toHaveBeenCalled();
  });

  it("a revert saves through the normal save path; Revert all too (AC 8, 9)", () => {
    const t = setup();
    t.externalWrite("A.\n\nB.\n", "A2.\n\nB2.\n");
    revertChange(editor.view, pendingItems(editor.state)[0].id);
    expect(t.deps.save).toHaveBeenCalledTimes(1);
    expect(last(t.states).count).toBe(1);
    t.controller.revertAll();
    expect(t.deps.save).toHaveBeenCalledTimes(2);
    expect(getEditorMarkdownForSync(editor).trim()).toBe("A.\n\nB.");
    expect(t.deps.showStatus).toHaveBeenCalledWith(
      expect.stringContaining("2 reverted"),
    );
  });

  it("Undo after a revert brings the change back into the bar", () => {
    const t = setup();
    t.externalWrite("A.\n", "A2.\n");
    t.controller.revertAll();
    expect(last(t.states).count).toBe(0);
    editor.commands.undo();
    expect(last(t.states).count).toBe(1);
  });

  it("a newer external write replaces the review (AC 17)", () => {
    const t = setup();
    t.externalWrite("A.\n\nB.\n", "A2.\n\nB2.\n");
    t.externalWrite("A2.\n\nB2.\n", "A2.\n\nB3.\n");
    expect(last(t.states).count).toBe(1);
    expect(t.deps.postSnapshot).toHaveBeenLastCalledWith({
      snapshot: "A2.\n\nB2.\n",
      agentContent: "A2.\n\nB3.\n",
    });
  });

  it("moves between changes and keeps or reverts the current one", () => {
    const t = setup();
    t.externalWrite("A.\n\nB.\n\nC.\n", "A2.\n\nB2.\n\nC2.\n");
    expect(last(t.states).count).toBe(3);
    t.controller.focusNext();
    const focused = getReviewState(editor.state).focusedId;
    expect(focused).not.toBeNull();
    t.controller.acceptCurrent();
    expect(last(t.states).count).toBe(2);
    const remaining = pendingItems(editor.state);
    expect(remaining).toHaveLength(2);
    t.controller.focusItem(remaining[0].id);
    expect(getReviewState(editor.state).focusedId).toBe(remaining[0].id);
    t.controller.revertCurrent();
    expect(t.deps.save).toHaveBeenCalled();
    expect(last(t.states).count).toBe(1);
    expect(last(t.states).changes).toHaveLength(1);
  });

  it("Open diff asks the host", () => {
    const t = setup();
    t.controller.openDiff();
    expect(t.deps.openDiff).toHaveBeenCalledTimes(1);
  });

  it("review merge keeps the user's edits and opens the agent's other blocks for review (AC 16)", () => {
    const t = setup();
    setMarkdownContentWithoutHistory(editor, "One mine.\n\nTwo.\n");
    t.controller.reviewMerge({
      baseline: "One.\n\nTwo.\n",
      mine: "One mine.\n\nTwo.\n",
      incoming: "One.\n\nTwo agent.\n",
    });
    expect(getEditorMarkdownForSync(editor).trim()).toBe(
      "One mine.\n\nTwo agent.",
    );
    expect(last(t.states).count).toBe(1);
    expect(t.deps.postSnapshot).toHaveBeenCalledWith({
      snapshot: "One mine.\n\nTwo.\n",
      agentContent: "One.\n\nTwo agent.\n",
    });
  });

  it("Revert agent change reverts from the snapshot after the bar was accepted, then saves (AC 13)", () => {
    const t = setup();
    t.externalWrite("A.\n\nB.\n", "A.\n\nB2.\n");
    t.controller.acceptAll();
    t.controller.revertExternalChange({
      snapshot: "A.\n\nB.\n",
      agentContent: "A.\n\nB2.\n",
    });
    expect(getEditorMarkdownForSync(editor).trim()).toBe("A.\n\nB.");
    expect(t.deps.save).toHaveBeenCalledTimes(1);
    expect(t.deps.showStatus).toHaveBeenLastCalledWith("Agent change reverted");
    // Again: nothing left.
    t.controller.revertExternalChange({
      snapshot: "A.\n\nB.\n",
      agentContent: "A.\n\nB2.\n",
    });
    expect(t.deps.save).toHaveBeenCalledTimes(1);
  });
  it("Reload / Take theirs clears an open review, removed blocks included (AC 17)", () => {
    const t = setup();
    t.externalWrite("A.\n\nB.\n\nC.\n", "A.\n\nC.\n");
    expect(pendingItems(editor.state).map((i) => i.kind)).toEqual(["removed"]);
    // The queue's reload(): the disk version, applied with no baseline.
    setMarkdownContentWithoutHistory(editor, "X.\n\nY.\n");
    t.controller.onExternalApplied("X.\n\nY.\n", null);
    expect(pendingItems(editor.state)).toEqual([]);
    expect(last(t.states).count).toBe(0);
    expect(t.bar.isVisible()).toBe(false);
    expect(
      editor.view.dom.querySelector("[data-testid='agent-review-removed']"),
    ).toBeNull();
    t.controller.revertAll();
    expect(getEditorMarkdownForSync(editor).trim()).toBe("X.\n\nY.");
  });

  it("a block the user deleted but the agent changed is a conflict, not dropped (AC 16)", () => {
    const t = setup();
    setMarkdownContentWithoutHistory(editor, "One.\n");
    t.controller.reviewMerge({
      baseline: "One.\n\nTwo.\n",
      mine: "One.\n",
      incoming: "One.\n\nTwo agent.\n",
    });
    const items = pendingItems(editor.state);
    expect(items.map((i) => i.kind)).toEqual(["conflict"]);
    expect(getEditorMarkdownForSync(editor).trim()).toBe("One.");
    expect(
      editor.view.dom.querySelector("[data-testid='agent-review-conflict']")
        ?.textContent,
    ).toContain("Two agent.");
    useAgents(editor.view, items[0].id);
    expect(getEditorMarkdownForSync(editor).trim()).toBe("One.\n\nTwo agent.");
    expect(pendingItems(editor.state)).toEqual([]);
    expect(t.deps.save).toHaveBeenCalled();
  });

  it("a merge resolved with Use mine and Accept only still ends saved (AC 16)", () => {
    const t = setup();
    setMarkdownContentWithoutHistory(editor, "One mine.\n\nTwo.\n\nThree.\n");
    t.controller.reviewMerge({
      baseline: "One.\n\nTwo.\n\nThree.\n",
      mine: "One mine.\n\nTwo.\n\nThree.\n",
      incoming: "One agent.\n\nTwo.\n\nThree agent.\n",
    });
    const items = pendingItems(editor.state);
    expect(items.map((i) => i.kind).sort()).toEqual(["changed", "conflict"]);
    expect(t.deps.save).not.toHaveBeenCalled();
    const conflict = items.find((i) => i.kind === "conflict");
    const other = items.find((i) => i.kind !== "conflict");
    useMine(editor.view, conflict!.id);
    expect(t.deps.save).not.toHaveBeenCalled();
    acceptChange(editor.view, other!.id);
    expect(t.deps.save).toHaveBeenCalledTimes(1);
    expect(getEditorMarkdownForSync(editor).trim()).toBe(
      "One mine.\n\nTwo.\n\nThree agent.",
    );
  });
});
