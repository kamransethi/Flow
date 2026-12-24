/** @jest-environment jsdom */

/**
 * Spec 142, AC 8, 9, 10, 11, 13, 16: revert, accept, merge and conflicts on a
 * real Editor (real undo stack, real serialisation).
 */

import type { Editor } from "@tiptap/core";
import { buildPanelsTestEditor } from "./panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../webview/core/editorExtensions";
import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import {
  acceptChange,
  revertChange,
  useAgents,
  useMine,
} from "../../webview/extensions/agentReview";
import {
  CANT_REVERT_REASON,
  acceptAllChanges,
  parseReviewDoc,
  revertAllChanges,
  mergeReviewTr,
  pendingItems,
  revertExternalChangeTr,
  startReviewTr,
  type ReviewItem,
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
  editor = buildPanelsTestEditor(["agentReview", "undoGrouping"], { element });
  return editor;
}

function doc(e: Editor, md: string) {
  const d = parseReviewDoc(e, md);
  if (!d) throw new Error("did not parse");
  return d;
}

function review(snapshot: string, next: string): Editor {
  const e = editor ?? mount();
  setMarkdownContentWithoutHistory(e, snapshot);
  const snap = doc(e, snapshot);
  setMarkdownContentWithoutHistory(e, next);
  e.view.dispatch(startReviewTr(e.state, snap));
  return e;
}

const md = (e: Editor) => getEditorMarkdownForSync(e).trim();
const byText = (e: Editor, text: string): ReviewItem => {
  const found = pendingItems(e.state).find(
    (i) =>
      i.after.textBetween(0, i.after.size, " ").includes(text) ||
      i.before.textBetween(0, i.before.size, " ").includes(text),
  );
  if (!found) throw new Error(`no item for ${text}`);
  return found;
};

/** Type at the end of the block holding `text`, as the user would. */
function typeInto(e: Editor, text: string, typed: string): void {
  let at = -1;
  e.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent.includes(text)) {
      at = pos + node.nodeSize - 1;
    }
    return at < 0;
  });
  e.view.dispatch(e.state.tr.insertText(typed, at));
}

describe("revert (AC 8, 9)", () => {
  it("restores a changed block in place; one undo brings the agent's text back", () => {
    const e = review(
      "A.\n\nGraph opens fast.\n\nC.",
      "A.\n\nGraph opens 3x faster.\n\nC.",
    );
    revertChange(e.view, byText(e, "3x").id);
    expect(md(e)).toBe("A.\n\nGraph opens fast.\n\nC.");
    expect(pendingItems(e.state)).toHaveLength(0);
    e.commands.undo();
    expect(md(e)).toBe("A.\n\nGraph opens 3x faster.\n\nC.");
    // The change is reviewable again after the undo.
    expect(pendingItems(e.state)).toHaveLength(1);
  });

  it("removes an added block", () => {
    const e = review("A.\n\nC.", "A.\n\nB.\n\nC.");
    revertChange(e.view, byText(e, "B.").id);
    expect(md(e)).toBe("A.\n\nC.");
  });

  it("reinserts a removed block at its original position", () => {
    const e = review("A.\n\nB.\n\nC.", "A.\n\nC.");
    revertChange(e.view, byText(e, "B.").id);
    expect(md(e)).toBe("A.\n\nB.\n\nC.");
  });

  it("Revert all reverts every pending change as one undo step", () => {
    const snap = "Head.\n\nOne.\n\nTwo.\n\nThree.";
    const next = "Head.\n\nOne changed.\n\nThree.\n\nFour.";
    const e = review(snap, next);
    expect(pendingItems(e.state).length).toBeGreaterThanOrEqual(3);
    revertAllChanges(e);
    expect(md(e)).toBe(snap);
    e.commands.undo();
    expect(md(e)).toBe(next);
  });
});

describe("edited blocks (AC 10)", () => {
  it("disables Revert with the reason once the user edited the block; Accept stays", () => {
    const e = review("A.\n\nGraph opens fast.", "A.\n\nGraph opens 3x faster.");
    typeInto(e, "3x", " today");
    const ctl = e.view.dom.querySelector(".agent-review-ctl");
    const buttons = [...(ctl?.querySelectorAll("button") ?? [])];
    const revert = buttons.find((b) => b.textContent?.startsWith("Revert"));
    const accept = buttons.find((b) => b.textContent?.startsWith("Accept"));
    expect(revert?.disabled).toBe(true);
    expect(revert?.textContent).toContain(CANT_REVERT_REASON);
    expect(accept?.disabled).toBe(false);
    // The model refuses too.
    expect(revertChange(e.view, byText(e, "3x").id)).toBe(false);
    expect(md(e)).toContain("3x faster. today");
  });
});

describe("no data loss (AC 11)", () => {
  it("keeps the user's edits to other blocks through accepts and reverts", () => {
    const e = review(
      "Mine one.\n\nAgent target.\n\nMine two.\n\nAgent other.",
      "Mine one.\n\nAgent target v2.\n\nMine two.\n\nAgent other v2.",
    );
    typeInto(e, "Mine one", " edited");
    typeInto(e, "Mine two", " edited");
    acceptChange(e.view, byText(e, "target").id);
    revertChange(e.view, byText(e, "other").id);
    expect(md(e)).toBe(
      "Mine one. edited\n\nAgent target v2.\n\nMine two. edited\n\nAgent other.",
    );
  });

  it("Accept all clears every decoration and changes nothing", () => {
    const e = review("A.\n\nB.", "A2.\n\nB2.\n\nC.");
    acceptAllChanges(e);
    expect(pendingItems(e.state)).toHaveLength(0);
    expect(e.view.dom.querySelector(".agent-review-block")).toBeNull();
    expect(md(e)).toBe("A2.\n\nB2.\n\nC.");
  });
});

describe("conflict merge (AC 16)", () => {
  const BASE = "Title.\n\nShared one.\n\nShared two.\n\nShared three.";

  function conflictEditor(mine: string, theirs: string): Editor {
    const e = mount();
    setMarkdownContentWithoutHistory(e, mine);
    e.view.dispatch(mergeReviewTr(e.state, doc(e, BASE), doc(e, theirs)));
    return e;
  }

  it("applies agent blocks that do not overlap the user's edits as reviewable changes", () => {
    const e = conflictEditor(
      "Title.\n\nShared one mine.\n\nShared two.\n\nShared three.",
      "Title.\n\nShared one.\n\nShared two.\n\nShared three agent.",
    );
    expect(md(e)).toBe(
      "Title.\n\nShared one mine.\n\nShared two.\n\nShared three agent.",
    );
    const items = pendingItems(e.state);
    expect(items.map((i) => i.kind)).toEqual(["changed"]);
    // Reverting it restores the user's (base) text.
    revertChange(e.view, items[0].id);
    expect(md(e)).toBe(
      "Title.\n\nShared one mine.\n\nShared two.\n\nShared three.",
    );
  });

  it("blocks both touched become conflicts with Use mine and Use agent's", () => {
    const e = conflictEditor(
      "Title.\n\nShared one.\n\nShared two mine.\n\nShared three.",
      "Title.\n\nShared one.\n\nShared two agent.\n\nShared three.",
    );
    const conflicts = pendingItems(e.state).filter(
      (i) => i.kind === "conflict",
    );
    expect(conflicts).toHaveLength(1);
    expect(md(e)).toContain("Shared two mine.");
    const box = e.view.dom.querySelector(
      '[data-testid="agent-review-conflict"]',
    );
    expect(box?.textContent).toContain("Shared two agent.");
    const labels = [...(box?.querySelectorAll("button") ?? [])].map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(["Use mine", "Use agent's"]);
    useAgents(e.view, conflicts[0].id);
    expect(md(e)).toBe(
      "Title.\n\nShared one.\n\nShared two agent.\n\nShared three.",
    );
    expect(pendingItems(e.state)).toHaveLength(0);
  });

  it("Use mine keeps the user's text and resolves the conflict", () => {
    const e = conflictEditor(
      "Title.\n\nShared one.\n\nShared two mine.\n\nShared three.",
      "Title.\n\nShared one.\n\nShared two agent.\n\nShared three.",
    );
    const [c] = pendingItems(e.state);
    useMine(e.view, c.id);
    expect(md(e)).toBe(
      "Title.\n\nShared one.\n\nShared two mine.\n\nShared three.",
    );
    expect(pendingItems(e.state)).toHaveLength(0);
  });
});

describe("conflict where the user deleted the agent's block (AC 16)", () => {
  const BASE = "Title.\n\nShared one.\n\nShared two.\n\nShared three.";
  const THEIRS = "Title.\n\nShared one.\n\nShared two agent.\n\nShared three.";
  const MINE = "Title.\n\nShared one.\n\nShared three.";

  function deletedEditor(): Editor {
    const e = mount();
    setMarkdownContentWithoutHistory(e, MINE);
    e.view.dispatch(mergeReviewTr(e.state, doc(e, BASE), doc(e, THEIRS)));
    return e;
  }

  it("shows the agent's block as a conflict instead of dropping it", () => {
    const e = deletedEditor();
    expect(md(e)).toBe(MINE);
    const items = pendingItems(e.state);
    expect(items.map((i) => i.kind)).toEqual(["conflict"]);
    const box = e.view.dom.querySelector(
      '[data-testid="agent-review-conflict"]',
    );
    expect(box?.textContent).toContain("Shared two agent.");
    const labels = [...(box?.querySelectorAll("button") ?? [])].map(
      (b) => b.textContent,
    );
    expect(labels).toEqual(["Use mine", "Use agent's"]);
  });

  it("Use agent's puts the agent's block back where it was", () => {
    const e = deletedEditor();
    useAgents(e.view, pendingItems(e.state)[0].id);
    expect(md(e)).toBe(THEIRS);
    expect(pendingItems(e.state)).toHaveLength(0);
  });

  it("Use mine keeps the deletion", () => {
    const e = deletedEditor();
    useMine(e.view, pendingItems(e.state)[0].id);
    expect(md(e)).toBe(MINE);
    expect(pendingItems(e.state)).toHaveLength(0);
  });

  it("stays pending while the user keeps typing elsewhere", () => {
    const e = deletedEditor();
    typeInto(e, "Shared one", " more");
    typeInto(e, "Shared three", " more");
    expect(pendingItems(e.state).map((i) => i.kind)).toEqual(["conflict"]);
    useAgents(e.view, pendingItems(e.state)[0].id);
    expect(md(e)).toBe(
      "Title.\n\nShared one. more\n\nShared two agent.\n\nShared three. more",
    );
  });
});

describe("Revert agent change (AC 13)", () => {
  it("reverts the whole last external change, keeping blocks the user edited since", () => {
    const snapshot = "Intro.\n\nOld fact.\n\nOld tail.";
    const agent = "Intro.\n\nNew fact.\n\nNew tail.";
    const e = review(snapshot, agent);
    acceptAllChanges(e);
    typeInto(e, "New tail", " plus mine");
    const tr = revertExternalChangeTr(e.state, doc(e, snapshot), doc(e, agent));
    expect(tr).not.toBeNull();
    if (tr) e.view.dispatch(tr);
    expect(md(e)).toBe("Intro.\n\nOld fact.\n\nNew tail. plus mine");
    e.commands.undo();
    expect(md(e)).toBe("Intro.\n\nNew fact.\n\nNew tail. plus mine");
  });

  it("is a no-op once already reverted", () => {
    const snapshot = "A.\n\nB.";
    const e = review(snapshot, "A.\n\nB2.");
    revertAllChanges(e);
    expect(
      revertExternalChangeTr(e.state, doc(e, snapshot), doc(e, "A.\n\nB2.")),
    ).toBeNull();
  });
});
