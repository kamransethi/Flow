/** Host-side inline diagram fence apply (spec 275). */
import * as vscode from "vscode";
import {
  applyFenceContent,
  isValidFenceOrigin,
} from "../../editor/diagramFenceApply";
import { enqueueDocumentEdit } from "../../core/documentEditQueue";

function makeDoc(text: string, eol = vscode.EndOfLine.LF) {
  let current = text;
  const doc = {
    uri: vscode.Uri.file("/workspace/note.md"),
    eol,
    getText: jest.fn(() => current),
    positionAt: (offset: number) => {
      const before = current.slice(0, offset);
      const lines = before.split("\n");
      return new vscode.Position(
        lines.length - 1,
        lines[lines.length - 1].length,
      );
    },
  } as unknown as vscode.TextDocument;
  return {
    doc,
    setText: (next: string) => {
      current = next;
    },
    editText: (edit: vscode.WorkspaceEdit): string => {
      const replace = (
        edit as unknown as {
          replaces: Array<{ range: vscode.Range; text: string }>;
        }
      ).replaces[0];
      const offsetOf = (pos: vscode.Position) => {
        const lines = current.split("\n");
        let offset = 0;
        for (let i = 0; i < pos.line; i++) offset += lines[i].length + 1;
        return offset + pos.character;
      };
      const start = offsetOf(replace.range.start);
      const end = offsetOf(replace.range.end);
      return current.slice(0, start) + replace.text + current.slice(end);
    },
  };
}

const NOTE = [
  "# Note",
  "",
  "```bpmn",
  "<old/>",
  "```",
  "",
  "```drawing",
  '{"elements":[]}',
  "```",
].join("\n");

let applyEdit: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  applyEdit = jest
    .spyOn(vscode.workspace, "applyEdit")
    .mockResolvedValue(true as never);
});

afterEach(() => {
  applyEdit.mockRestore();
});

describe("applyFenceContent (spec 275)", () => {
  it("replaces only the matching fence body and reports ok", async () => {
    const { doc, editText } = makeDoc(NOTE);
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<new/>",
    );
    expect(result).toEqual({ ok: true });
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    expect(edit.size).toBe(1);
    expect(editText(edit)).toBe(NOTE.replace("<old/>", "<new/>"));
  });

  it("applies every text format and preserves an alias fence opener", async () => {
    const aliasNote = [
      "# Note",
      "",
      "```drawing",
      '{"elements":[]}',
      "```",
      "",
    ].join("\n");
    const alias = makeDoc(aliasNote);
    const aliasResult = await applyFenceContent(
      alias.doc,
      "excalidraw",
      { index: 1, body: '{"elements":[]}' },
      '{"elements":[1]}',
    );
    expect(aliasResult).toEqual({ ok: true });
    const aliasEdit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    expect(alias.editText(aliasEdit)).toBe(
      aliasNote.replace('{"elements":[]}', '{"elements":[1]}'),
    );

    for (const [fence, body, next] of [
      ["mermaid", "graph TD\nA-->B", "graph TD\nA-->C"],
      ["ofk", "a -> b", "x -> y"],
      ["d2", "a -> b", "c -> d"],
      ["dot", "digraph { a -> b }", "digraph { x -> y }"],
    ]) {
      applyEdit.mockClear();
      const note = ["# Note", "", "```" + fence, body, "```", ""].join("\n");
      const { doc, editText } = makeDoc(note);
      const result = await applyFenceContent(
        doc,
        fence,
        { index: 1, body },
        next,
      );
      expect(result).toEqual({ ok: true });
      const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
      expect(editText(edit)).toBe(note.replace(body, next));
      expect(editText(edit)).toContain("```" + fence);
    }
  });

  it("preserves CRLF line endings", async () => {
    const crlf = NOTE.replace(/\n/g, "\r\n");
    const { doc, editText } = makeDoc(crlf, vscode.EndOfLine.CRLF);
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<a/>\n<b/>",
    );
    expect(result).toEqual({ ok: true });
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    expect(editText(edit)).toBe(crlf.replace("<old/>", "<a/>\r\n<b/>"));
  });

  it("supports an empty fence body and a one-line replacement", async () => {
    const { doc, editText } = makeDoc("```form\n\n```\n");
    const result = await applyFenceContent(
      doc,
      "form",
      { index: 1, body: "" },
      '{"type":"default"}',
    );
    expect(result).toEqual({ ok: true });
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    expect(editText(edit)).toBe('```form\n{"type":"default"}\n```\n');
  });

  it("replaces a blockquoted fence body and keeps the quote prefix", async () => {
    const src = "> ```bpmn\n> <old/>\n> ```\n";
    const { doc, editText } = makeDoc(src);
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<a/>\n<b/>",
    );
    expect(result).toEqual({ ok: true });
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    expect(editText(edit)).toBe("> ```bpmn\n> <a/>\n> <b/>\n> ```\n");
  });

  it("refuses a fence inside an HTML comment", async () => {
    const { doc } = makeDoc("<!--\n```bpmn\n<old/>\n```\n-->\n");
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<new/>",
    );
    expect(result.ok).toBe(false);
    expect(applyEdit).not.toHaveBeenCalled();
  });

  it("adds a newline when inserting into an opening fence at EOF", async () => {
    const { doc, editText } = makeDoc("```bpmn");
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "" },
      "<new/>",
    );
    expect(result).toEqual({ ok: true });
    const edit = applyEdit.mock.calls[0][0] as vscode.WorkspaceEdit;
    expect(editText(edit)).toBe("```bpmn\n<new/>");
  });

  it("refuses when the note block changed and never calls applyEdit", async () => {
    const { doc } = makeDoc(NOTE.replace("<old/>", "<edited/>"));
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<new/>",
    );
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("Nothing was saved");
    expect(applyEdit).not.toHaveBeenCalled();
  });

  it("refuses a duplicate block when the ordinal shifted", async () => {
    const dup = [
      "```bpmn",
      "<same/>",
      "```",
      "",
      "```bpmn",
      "<same/>",
      "```",
    ].join("\n");
    const shifted = dup.replace("```bpmn", "```bpmn\n<other/>\n```\n\n```bpmn");
    const { doc } = makeDoc(shifted);
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<same/>" },
      "<new/>",
    );
    expect(result.ok).toBe(false);
    expect(applyEdit).not.toHaveBeenCalled();
  });

  it("reports a rejected WorkspaceEdit as not saved", async () => {
    applyEdit.mockResolvedValue(false as never);
    const { doc } = makeDoc(NOTE);
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<new/>",
    );
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("rejected");
  });

  it("reports an applyEdit exception as not saved", async () => {
    applyEdit.mockRejectedValue(new Error("locked"));
    const { doc } = makeDoc(NOTE);
    const result = await applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<new/>",
    );
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("locked");
  });

  it("serializes behind a queued note edit and refuses the stale target", async () => {
    const { doc, setText } = makeDoc(NOTE);
    let release: (() => void) | undefined;
    const first = enqueueDocumentEdit(doc.uri.toString(), async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      setText(NOTE.replace("<old/>", "<edited/>"));
    });
    const applying = applyFenceContent(
      doc,
      "bpmn",
      { index: 1, body: "<old/>" },
      "<new/>",
    );
    await Promise.resolve();
    release?.();
    await first;
    const result = await applying;
    expect(result.ok).toBe(false);
    expect(applyEdit).not.toHaveBeenCalled();
  });
});

describe("isValidFenceOrigin", () => {
  it("accepts an object with a positive integer index and string body", () => {
    expect(isValidFenceOrigin({ index: 1, body: "" })).toBe(true);
    expect(isValidFenceOrigin({ index: 2, body: "x" })).toBe(true);
  });

  it.each([
    undefined,
    null,
    { index: 0, body: "x" },
    { index: 1.5, body: "x" },
    { index: 1 },
    { body: "x" },
  ])("rejects %p", (value) => {
    expect(isValidFenceOrigin(value)).toBe(false);
  });
});
