/** @jest-environment jsdom */
import { Editor, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import { TextSelection } from "@tiptap/pm/state";
import {
  ObsidianCommentInline,
  ObsidianCommentBlock,
} from "../../../webview/extensions/obsidianComment";
import { DialogSystem } from "../../../webview/core/dialogSystem";
import {
  runEditorCommand,
  getEditorCommand,
} from "../../../webview/core/editorCommands";
import { setCurrentDocumentPath } from "../../../webview/core/documentPath";
import { runBlockMenuCommand } from "../../../webview/core/blockMenu";
import {
  buildReviewHandoffPrompt,
  parseObsidianComments,
} from "../../../shared/reviewComments";
import { MessageType } from "../../../shared/messageTypes";
import { featureRegistry } from "../../../webview/core/featureRegistry";
import { dispatchHostMessage } from "../../../webview/core/hostMessageRouter";

const Frontmatter = Node.create({
  name: "frontmatter",
  group: "block",
  content: "text*",
  renderHTML() {
    return ["div", 0];
  },
  parseHTML() {
    return [{ tag: "div[data-frontmatter]" }];
  },
});

let editor: Editor;
let posted: Array<Record<string, unknown>>;
let writeText: jest.Mock;
let formSpy: jest.SpyInstance;

function createEditor(content: unknown): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit,
      Table,
      TableRow,
      TableCell,
      TableHeader,
      ObsidianCommentInline,
      ObsidianCommentBlock,
      Frontmatter,
    ],
    content: content as never,
  });
}

function paragraph(value: string) {
  return {
    type: "paragraph",
    content: [{ type: "text", text: value }],
  };
}

function commentInline(raw: string) {
  return {
    type: "obsidianCommentInline",
    content: [{ type: "text", text: raw }],
  };
}

function commentBlock(raw: string) {
  return {
    type: "obsidianCommentBlock",
    content: [{ type: "text", text: raw }],
  };
}

function comments() {
  const out: Array<{ type: string; text: string; pos: number }> = [];
  editor.state.doc.descendants((node, pos) => {
    if (
      node.type.name === "obsidianCommentInline" ||
      node.type.name === "obsidianCommentBlock"
    ) {
      out.push({ type: node.type.name, text: node.textContent, pos });
      return false;
    }
    return true;
  });
  return out;
}

function statusMessages(): string[] {
  return posted
    .filter((m) => m.type === MessageType.SHOW_STATUS)
    .map((m) => String(m.message));
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  if (
    !(Range.prototype as unknown as { getClientRects?: unknown }).getClientRects
  ) {
    (
      Range.prototype as unknown as { getClientRects: () => unknown[] }
    ).getClientRects = () => [];
    (
      Range.prototype as unknown as { getBoundingClientRect: () => unknown }
    ).getBoundingClientRect = () => ({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  }
  posted = [];
  writeText = jest.fn().mockResolvedValue(undefined);
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (msg: Record<string, unknown>) => posted.push(msg),
  };
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  formSpy = jest
    .spyOn(DialogSystem, "form")
    .mockResolvedValue({ author: "Dana", text: "Check this" });
  featureRegistry.applySettings(
    { reviewCommentAuthor: "" } as never,
    {} as never,
  );
});

afterEach(() => {
  editor?.destroy();
  formSpy.mockRestore();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  delete (window as unknown as { vscode?: unknown }).vscode;
});

describe("review comment commands", () => {
  it("registers the six commands with no default shortcuts", () => {
    for (const id of [
      "reviewComment.insert",
      "reviewComment.edit",
      "reviewComment.resolve",
      "reviewComment.next",
      "reviewComment.previous",
      "reviewComment.copyPrompt",
    ] as const) {
      const command = getEditorCommand(id);
      expect(command).toBeDefined();
      expect(command?.shortcut).toBeUndefined();
    }
  });

  it("inserts an inline comment after a selection inside one paragraph", async () => {
    editor = createEditor({ type: "doc", content: [paragraph("Hello world")] });
    editor.commands.setTextSelection({ from: 1, to: 6 });
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).toHaveBeenCalled();
    const list = comments();
    expect(list).toHaveLength(1);
    expect(list[0].type).toBe("obsidianCommentInline");
    expect(list[0].text).toBe("%% Dana: Check this %%");
    const text = editor.state.doc.textContent;
    expect(text).toBe("Hello %% Dana: Check this %% world");
  });

  it("prefills Author from the reviewCommentAuthor setting update", async () => {
    featureRegistry.applySettings(
      { reviewCommentAuthor: "Rin" } as never,
      {} as never,
    );
    editor = createEditor({
      type: "doc",
      content: [paragraph("Hello world")],
    });
    editor.commands.setTextSelection({ from: 1, to: 6 });
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy.mock.calls[0][0].fields[0].value).toBe("Rin");
    featureRegistry.applySettings(
      { reviewCommentAuthor: "" } as never,
      {} as never,
    );
  });

  it("saves the first entered author to review.commentAuthor and prefills the next composer", async () => {
    editor = createEditor({
      type: "doc",
      content: [paragraph("Target"), paragraph("Next")],
    });
    editor.commands.setTextSelection(3);
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(posted).toContainEqual({
      type: MessageType.UPDATE_SETTING,
      key: "review.commentAuthor",
      value: "Dana",
    });
    expect(comments()).toHaveLength(1);

    formSpy.mockClear();
    editor.commands.setTextSelection(editor.state.doc.content.size - 2);
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).toHaveBeenCalledTimes(1);
    expect(formSpy.mock.calls[0][0].fields[0].value).toBe("Dana");
    dispatchHostMessage(
      {
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key: "review.commentAuthor",
        ok: true,
      },
      {
        getEditor: () => editor,
        vscode: { postMessage: () => {} },
        getCurrentFrontmatter: () => null,
      },
    );
  });

  it("does not overwrite a saved author in edit mode or on a different-author insert", async () => {
    editor = createEditor({
      type: "doc",
      content: [paragraph("Text"), commentBlock("%% Sam: Original %%")],
    });
    const pos = comments()[0].pos;
    editor.commands.setNodeSelection(pos);
    formSpy.mockResolvedValue({ author: "Dana", text: "Updated" });
    runEditorCommand("reviewComment.edit", editor);
    await flush();
    expect(posted.filter((m) => m.type === MessageType.UPDATE_SETTING)).toEqual(
      [],
    );

    featureRegistry.applySettings(
      { reviewCommentAuthor: "Rin" } as never,
      {} as never,
    );
    editor.commands.setTextSelection(2);
    formSpy.mockResolvedValue({ author: "Sam", text: "Different author" });
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(posted.filter((m) => m.type === MessageType.UPDATE_SETTING)).toEqual(
      [],
    );
  });

  it("keeps the comment and notifies when saving the first author fails", async () => {
    editor = createEditor({
      type: "doc",
      content: [paragraph("Target")],
    });
    editor.commands.setTextSelection(3);
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(comments()).toHaveLength(1);
    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.UPDATE_SETTING,
        key: "review.commentAuthor",
        value: "Dana",
      }),
    );
    dispatchHostMessage(
      {
        type: MessageType.SETTINGS_UPDATE_RESULT,
        key: "review.commentAuthor",
        ok: false,
        error: "disk full",
      },
      {
        getEditor: () => editor,
        vscode: { postMessage: () => {} },
        getCurrentFrontmatter: () => null,
      },
    );
    expect(statusMessages().join(" ")).toMatch(
      /could not save review comment author: disk full/i,
    );
    expect(comments()).toHaveLength(1);
  });

  it("inserts a block comment as its own line after the target block", async () => {
    editor = createEditor({
      type: "doc",
      content: [paragraph("Target"), paragraph("Next")],
    });
    editor.commands.setTextSelection(3);
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    const list = comments();
    expect(list).toHaveLength(1);
    expect(list[0].type).toBe("obsidianCommentBlock");
    expect(editor.state.doc.childCount).toBe(3);
    expect(editor.state.doc.child(1).type.name).toBe("obsidianCommentBlock");
  });

  it("refuses an inline comment inside code and shows a message", async () => {
    editor = createEditor({
      type: "doc",
      content: [
        {
          type: "codeBlock",
          content: [{ type: "text", text: "const a = 1;" }],
        },
      ],
    });
    editor.commands.setTextSelection({ from: 1, to: 5 });
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).not.toHaveBeenCalled();
    expect(statusMessages().join(" ")).toMatch(/code/i);
    expect(comments()).toEqual([]);
  });

  it("refuses a caret inside frontmatter and shows a message", async () => {
    editor = createEditor({
      type: "doc",
      content: [
        { type: "frontmatter", content: [{ type: "text", text: "title: X" }] },
      ],
    });
    editor.commands.setTextSelection(2);
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).not.toHaveBeenCalled();
    expect(statusMessages().join(" ")).toMatch(/frontmatter/i);
  });

  it("refuses a multi-block selection with guidance", async () => {
    editor = createEditor({
      type: "doc",
      content: [paragraph("One"), paragraph("Two")],
    });
    editor.view.dispatch(
      editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, 1, 8),
      ),
    );
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).not.toHaveBeenCalled();
    expect(statusMessages().join(" ")).toMatch(/one block|block form/i);
  });

  it("rejects | in a comment targeting a table cell with guidance", async () => {
    formSpy.mockResolvedValue(null);
    editor = createEditor({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  attrs: { colspan: 1, rowspan: 1, colwidth: null },
                  content: [paragraph("Cell text")],
                },
              ],
            },
          ],
        },
      ],
    });
    editor.commands.setTextSelection({ from: 4, to: 8 });
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).toHaveBeenCalled();
    const options = formSpy.mock.calls[0][0];
    const errors = options.validate?.({ author: "Dana", text: "has | pipe" });
    expect(errors?.text).toMatch(/block form after the table/i);
    expect(comments()).toEqual([]);
  });

  it("opens edit when the selection is inside an existing comment", async () => {
    editor = createEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Text " },
            commentInline("%% Sam: Original %%"),
          ],
        },
      ],
    });
    const pos = comments()[0].pos;
    editor.commands.setNodeSelection(pos);
    runEditorCommand("reviewComment.insert", editor);
    await flush();
    expect(formSpy).toHaveBeenCalledTimes(1);
    expect(formSpy.mock.calls[0][0].title).toBe("Edit review comment");
  });

  it("does not overwrite a different comment that replaced the target while saving", async () => {
    const editorRef: { current?: Editor } = {};
    formSpy.mockImplementation(async () => {
      const current = editorRef.current!;
      const pos = comments()[0].pos;
      const next = current.schema.nodes.obsidianCommentBlock.create(
        null,
        current.schema.text("%% Sam: Different %%"),
      );
      const node = current.state.doc.nodeAt(pos)!;
      current.view.dispatch(
        current.state.tr.replaceWith(pos, pos + node.nodeSize, next),
      );
      return { author: "Dana", text: "Updated" };
    });
    editor = createEditor({
      type: "doc",
      content: [commentBlock("%% Sam: Original %%")],
    });
    editorRef.current = editor;
    const pos = comments()[0].pos;
    editor.commands.setNodeSelection(pos);
    runEditorCommand("reviewComment.edit", editor);
    await flush();
    expect(comments().map((c) => c.text)).toEqual(["%% Sam: Different %%"]);
    expect(statusMessages().join(" ")).toMatch(/changed/i);
  });

  it("edits a comment in place", async () => {
    formSpy.mockResolvedValue({ author: "Dana", text: "Updated" });
    editor = createEditor({
      type: "doc",
      content: [paragraph("Text"), commentBlock("%% Sam: Original %%")],
    });
    const pos = comments()[0].pos;
    editor.commands.setNodeSelection(pos);
    runEditorCommand("reviewComment.edit", editor);
    await flush();
    expect(comments()[0].text).toBe("%% Dana: Updated %%");
  });

  it("resolve deletes exactly that node in one undoable transaction", async () => {
    editor = createEditor({
      type: "doc",
      content: [
        paragraph("A"),
        commentBlock("%% Sam: Remove me %%"),
        paragraph("B"),
      ],
    });
    const pos = comments()[0].pos;
    editor.commands.setNodeSelection(pos);
    runEditorCommand("reviewComment.resolve", editor);
    expect(comments()).toEqual([]);
    expect(editor.state.doc.textContent).toBe("AB");
    expect(editor.can().undo()).toBe(true);
    editor.commands.undo();
    expect(comments()).toHaveLength(1);
    expect(comments()[0].text).toBe("%% Sam: Remove me %%");
  });

  it("next and previous move between comments and wrap", () => {
    editor = createEditor({
      type: "doc",
      content: [
        paragraph("A "),
        commentBlock("%% A: one %%"),
        paragraph("B "),
        commentBlock("%% B: two %%"),
      ],
    });
    const positions = comments().map((c) => c.pos);
    editor.commands.setNodeSelection(positions[0]);
    runEditorCommand("reviewComment.next", editor);
    expect(editor.state.selection.from).toBe(positions[1]);
    runEditorCommand("reviewComment.next", editor);
    expect(editor.state.selection.from).toBe(positions[0]);
    runEditorCommand("reviewComment.previous", editor);
    expect(editor.state.selection.from).toBe(positions[1]);
  });

  it("copyPrompt copies the fixed prompt naming the document path", async () => {
    editor = createEditor({ type: "doc", content: [paragraph("A")] });
    setCurrentDocumentPath("docs/plan.md");
    runEditorCommand("reviewComment.copyPrompt", editor);
    await flush();
    expect(writeText).toHaveBeenCalledWith(
      buildReviewHandoffPrompt("docs/plan.md"),
    );
  });

  it("parses the raw node content as a review comment", () => {
    expect(parseObsidianComments(comments()[0]?.text ?? "")).toEqual([]);
    editor = createEditor({
      type: "doc",
      content: [commentBlock("%% Dana: Hello %%")],
    });
    expect(parseObsidianComments(comments()[0].text)[0]).toMatchObject({
      author: "Dana",
      text: "Hello",
    });
  });

  function rangeOf(needle: string): { from: number; to: number } {
    let found: { from: number; to: number } | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (found) return false;
      if (node.isText && node.text?.includes(needle)) {
        const offset = node.text.indexOf(needle);
        found = { from: pos + offset, to: pos + offset + needle.length };
        return false;
      }
      return true;
    });
    if (!found) throw new Error(`text not found: ${needle}`);
    return found;
  }

  describe("slash comments in text blocks (spec 257)", () => {
    it.each([
      [
        "mid",
        "The release ships on /comme March 3.",
        "The release ships on %% Dana: Check this %% March 3.",
      ],
      [
        "start",
        "/comme The release ships.",
        "%% Dana: Check this %% The release ships.",
      ],
      [
        "end",
        "The release ships /comme",
        "The release ships %% Dana: Check this %%",
      ],
    ])(
      "inserts an inline pill at the trigger in a paragraph (%s)",
      async (_where, text, expected) => {
        editor = createEditor({ type: "doc", content: [paragraph(text)] });
        const range = rangeOf("/comme");
        editor.commands.setTextSelection(range.to);
        runBlockMenuCommand(editor, "reviewComment.insert", { range });
        await flush();
        expect(comments()).toHaveLength(1);
        expect(comments()[0].type).toBe("obsidianCommentInline");
        expect(editor.state.doc.textContent).toBe(expected);
      },
    );

    it("inserts an inline pill inside a heading, list item and table cell", async () => {
      editor = createEditor({
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Release /comme plan" }],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [paragraph("Item /comme text")],
              },
            ],
          },
          {
            type: "table",
            content: [
              {
                type: "tableRow",
                content: [
                  {
                    type: "tableCell",
                    attrs: { colspan: 1, rowspan: 1, colwidth: null },
                    content: [paragraph("Cell /comme text")],
                  },
                ],
              },
            ],
          },
        ],
      });
      for (let i = 0; i < 3; i++) {
        const range = rangeOf("/comme");
        editor.commands.setTextSelection(range.to);
        runBlockMenuCommand(editor, "reviewComment.insert", { range });
        await flush();
      }
      expect(comments().map((c) => c.type)).toEqual([
        "obsidianCommentInline",
        "obsidianCommentInline",
        "obsidianCommentInline",
      ]);
      expect(editor.state.doc.textContent).toBe(
        "Release %% Dana: Check this %% planItem %% Dana: Check this %% textCell %% Dana: Check this %% text",
      );
      expect(editor.state.doc.child(0).type.name).toBe("heading");
      expect(editor.state.doc.child(1).type.name).toBe("bulletList");
      expect(editor.state.doc.child(2).type.name).toBe("table");
    });

    it("cancel consumes the slash trigger and keeps the surrounding text", async () => {
      formSpy.mockResolvedValue(null);
      editor = createEditor({
        type: "doc",
        content: [paragraph("The release ships on /comme March 3.")],
      });
      const range = rangeOf("/comme");
      editor.commands.setTextSelection(range.to);
      runBlockMenuCommand(editor, "reviewComment.insert", { range });
      await flush();
      expect(comments()).toEqual([]);
      expect(editor.state.doc.textContent).not.toContain("/comme");
      expect(editor.state.doc.textContent).toContain("March 3.");
    });

    it("keeps the block form when the slash is alone in an empty paragraph", async () => {
      editor = createEditor({
        type: "doc",
        content: [paragraph("/comme"), paragraph("Keep me")],
      });
      const range = rangeOf("/comme");
      editor.commands.setTextSelection(range.to);
      runBlockMenuCommand(editor, "reviewComment.insert", { range });
      await flush();
      expect(comments().map((c) => c.type)).toEqual(["obsidianCommentBlock"]);
      expect(editor.state.doc.firstChild?.type.name).toBe(
        "obsidianCommentBlock",
      );
      expect(editor.state.doc.textContent).toContain("Keep me");
    });

    it("rejects slash comments in code and frontmatter, keeping the typed text", async () => {
      editor = createEditor({
        type: "doc",
        content: [
          {
            type: "codeBlock",
            content: [{ type: "text", text: "/comme code" }],
          },
        ],
      });
      let range = rangeOf("/comme");
      editor.commands.setTextSelection(range.to);
      runBlockMenuCommand(editor, "reviewComment.insert", { range });
      await flush();
      expect(formSpy).not.toHaveBeenCalled();
      expect(editor.state.doc.textContent).toBe("/comme code");
      expect(statusMessages().join(" ")).toMatch(/code/i);
      editor.destroy();
      editor = createEditor({
        type: "doc",
        content: [
          {
            type: "frontmatter",
            content: [{ type: "text", text: "title: /comme" }],
          },
        ],
      });
      range = rangeOf("/comme");
      editor.commands.setTextSelection(range.to);
      runBlockMenuCommand(editor, "reviewComment.insert", { range });
      await flush();
      expect(formSpy).not.toHaveBeenCalled();
      expect(editor.state.doc.textContent).toBe("title: /comme");
      expect(statusMessages().join(" ")).toMatch(/frontmatter/i);
    });
  });

  describe("delete from the edit composer (spec 257)", () => {
    it("offers a far-left Delete only when editing, and removes exactly the inline node in one undoable transaction", async () => {
      formSpy.mockResolvedValue(null);
      editor = createEditor({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Hello " },
              commentInline("%% Dana: Remove me %%"),
              { type: "text", text: " world" },
            ],
          },
        ],
      });
      const pos = comments()[0].pos;
      editor.commands.setNodeSelection(pos);
      runEditorCommand("reviewComment.edit", editor);
      await flush();
      const options = formSpy.mock.calls[0][0];
      expect(options.destructive).toEqual({
        label: "Delete",
        onClick: expect.any(Function),
      });
      expect(options.primary).toBe("Save");
      const close = jest.fn();
      const focusSpy = jest.spyOn(editor.view, "focus");
      options.destructive.onClick({ values: {}, close });
      expect(close).toHaveBeenCalledWith(null);
      expect(comments()).toEqual([]);
      expect(editor.state.doc.textContent).toBe("Hello  world");
      expect(editor.state.doc.firstChild?.type.name).toBe("paragraph");
      expect(focusSpy).toHaveBeenCalled();
      expect(editor.state.selection.empty).toBe(true);
      expect(editor.can().undo()).toBe(true);
      editor.commands.undo();
      expect(comments()).toHaveLength(1);
      expect(comments()[0].text).toBe("%% Dana: Remove me %%");
    });

    it("removes a block comment and preserves neighboring blocks", async () => {
      formSpy.mockResolvedValue(null);
      editor = createEditor({
        type: "doc",
        content: [
          paragraph("Before"),
          commentBlock("%% Sam: Block to delete %%"),
          paragraph("After"),
        ],
      });
      const pos = comments()[0].pos;
      editor.commands.setNodeSelection(pos);
      runEditorCommand("reviewComment.edit", editor);
      await flush();
      const options = formSpy.mock.calls[0][0];
      const close = jest.fn();
      options.destructive.onClick({ values: {}, close });
      expect(comments()).toEqual([]);
      expect(editor.state.doc.childCount).toBe(2);
      expect(editor.state.doc.textContent).toBe("BeforeAfter");
    });

    it("does not delete a different comment that replaced the target while editing", async () => {
      formSpy.mockResolvedValue(null);
      editor = createEditor({
        type: "doc",
        content: [commentBlock("%% Sam: Original %%")],
      });
      const pos = comments()[0].pos;
      editor.commands.setNodeSelection(pos);
      runEditorCommand("reviewComment.edit", editor);
      await flush();
      const options = formSpy.mock.calls[0][0];
      const next = editor.schema.nodes.obsidianCommentBlock.create(
        null,
        editor.schema.text("%% Sam: Different %%"),
      );
      const node = editor.state.doc.nodeAt(pos)!;
      editor.view.dispatch(
        editor.state.tr.replaceWith(pos, pos + node.nodeSize, next),
      );
      const close = jest.fn();
      options.destructive.onClick({ values: {}, close });
      expect(close).toHaveBeenCalledWith(null);
      expect(comments().map((c) => c.text)).toEqual(["%% Sam: Different %%"]);
      expect(statusMessages().join(" ")).toMatch(/changed/i);
    });

    it("does not offer Delete in the insert composer", async () => {
      editor = createEditor({
        type: "doc",
        content: [paragraph("Target")],
      });
      editor.commands.setTextSelection(3);
      runEditorCommand("reviewComment.insert", editor);
      await flush();
      expect(formSpy.mock.calls[0][0].destructive).toBeUndefined();
    });
  });
});
