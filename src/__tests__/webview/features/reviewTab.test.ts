/** @jest-environment jsdom */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  ObsidianCommentInline,
  ObsidianCommentBlock,
} from "../../../webview/extensions/obsidianComment";
import {
  mountReviewTab,
  listReviewCards,
} from "../../../webview/features/reviewTab";
import { DialogSystem } from "../../../webview/core/dialogSystem";
import { setCurrentDocumentPath } from "../../../webview/core/documentPath";
import { buildReviewHandoffPrompt } from "../../../shared/reviewComments";
import { listInspectorTabs } from "../../../webview/core/inspectorTabs";

function paragraph(text: string) {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

function inline(raw: string) {
  return {
    type: "obsidianCommentInline",
    content: [{ type: "text", text: raw }],
  };
}

function block(raw: string) {
  return {
    type: "obsidianCommentBlock",
    content: [{ type: "text", text: raw }],
  };
}

let editor: Editor;
let container: HTMLElement;
let writeText: jest.Mock;
let formSpy: jest.SpyInstance;

function makeEditor(content: unknown[]): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, ObsidianCommentInline, ObsidianCommentBlock],
    content: { type: "doc", content } as never,
  });
}

beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: jest.fn(),
  };
  formSpy = jest.spyOn(DialogSystem, "form").mockResolvedValue(null);
});

afterEach(() => {
  editor?.destroy();
  formSpy.mockRestore();
  document.body.innerHTML = "";
  delete (window as unknown as { vscode?: unknown }).vscode;
});

describe("Review tab (spec 203)", () => {
  it("registers as the Review tab with the comment icon", () => {
    expect(listInspectorTabs().find((t) => t.id === "review")).toMatchObject({
      label: "Review",
      icon: "comment",
    });
  });

  it("lists comments in document order with author, text and context excerpt", () => {
    editor = makeEditor([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "The release ships on March 3. " },
          inline("%% Dana: Confirm the rollout date. %%"),
        ],
      },
      block("%% Priya: This table needs a source. %%"),
    ]);
    const cards = listReviewCards(editor);
    expect(cards.map((c) => c.author)).toEqual(["Dana", "Priya"]);
    expect(cards[0].context).toContain("The release ships on March 3.");
    expect(cards[1].context).toBe("");
  });

  it("renders cards, count badge and empty state, and refreshes on edits", () => {
    editor = makeEditor([
      paragraph("Before"),
      block("%% Dana: First %%"),
      block("%% Priya: Second %%"),
    ]);
    const tab = mountReviewTab(container, () => editor);
    expect(container.querySelectorAll(".ui-review-card")).toHaveLength(2);
    expect(container.querySelector(".ui-review-count")?.textContent).toBe("2");
    expect(
      container.querySelector<HTMLElement>(".ui-empty-state")!.hidden,
    ).toBe(true);

    // Remove one node through a transaction and refresh.
    const pos = listReviewCards(editor)[0].pos;
    const node = editor.state.doc.nodeAt(pos)!;
    editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
    tab.refresh();
    expect(container.querySelectorAll(".ui-review-card")).toHaveLength(1);
    expect(container.querySelector(".ui-review-count")?.textContent).toBe("1");
    tab.dispose();
  });

  it("shows the empty state when there are no review comments", () => {
    editor = makeEditor([paragraph("Plain")]);
    mountReviewTab(container, () => editor);
    expect(container.querySelectorAll(".ui-review-card")).toHaveLength(0);
    const empty = container.querySelector<HTMLElement>(".ui-empty-state")!;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain("No review comments");
  });

  it("Resolve removes the comment and updates the count", () => {
    editor = makeEditor([
      paragraph("A"),
      block("%% Dana: Remove me %%"),
      paragraph("B"),
    ]);
    mountReviewTab(container, () => editor);
    const resolve = Array.from(
      container.querySelectorAll<HTMLButtonElement>(".ui-review-card button"),
    ).find((b) => b.textContent?.includes("Resolve"))!;
    resolve.click();
    expect(container.querySelectorAll(".ui-review-card")).toHaveLength(0);
    expect(container.querySelector(".ui-review-count")?.textContent).toBe("0");
  });

  it("Edit opens the prefilled form for that comment", () => {
    editor = makeEditor([block("%% Dana: Edit me %%")]);
    mountReviewTab(container, () => editor);
    const edit = Array.from(
      container.querySelectorAll<HTMLButtonElement>(".ui-review-card button"),
    ).find((b) => b.textContent?.includes("Edit"))!;
    edit.click();
    expect(formSpy).toHaveBeenCalled();
    const options = formSpy.mock.calls[0][0];
    expect(options.title).toBe("Edit review comment");
    expect(options.fields[0].value).toBe("Dana");
    expect(options.fields[1].value).toBe("Edit me");
  });

  it("Copy agent prompt copies the fixed prompt", async () => {
    editor = makeEditor([block("%% Dana: Note %%")]);
    setCurrentDocumentPath("docs/plan.md");
    mountReviewTab(container, () => editor);
    const copy = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        ".ui-review-toolbar button",
      ),
    ).find((b) => b.textContent?.includes("Copy agent prompt"))!;
    copy.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(
      buildReviewHandoffPrompt("docs/plan.md"),
    );
  });

  it("markers are keyboard focusable with an accessible label and open edit on Enter", () => {
    editor = makeEditor([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Text " },
          inline("%% Dana: Accessible note %%"),
        ],
      },
      block("%% Priya: Block note %%"),
    ]);
    const markers = Array.from(
      document.querySelectorAll<HTMLElement>("[data-obsidian-comment]"),
    );
    expect(markers).toHaveLength(2);
    expect(markers[0].tabIndex).toBe(0);
    expect(markers[0].getAttribute("role")).toBe("button");
    expect(markers[0].getAttribute("aria-label")).toBe("Dana: Accessible note");
    expect(markers[1].getAttribute("aria-label")).toBe("Priya: Block note");
    expect(markers[1].textContent).toContain("Priya");
    expect(markers[1].textContent).toContain("Block note");
    markers[0].dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(formSpy).toHaveBeenCalled();
  });
});
