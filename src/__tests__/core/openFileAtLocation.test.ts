import * as vscode from "vscode";
import { openFileAtLocation } from "../../core/openFileAtLocation";

/** A fake editor whose document has `lineCount` lines. */
function mockEditorWithLines(lineCount: number) {
  const editor = {
    selection: undefined as unknown,
    revealRange: jest.fn(),
    document: {
      lineCount,
      lineAt: (line: number) => ({
        range: {
          start: { line, character: 0 },
          end: { line, character: 10 },
        },
      }),
    },
  };
  (vscode.window.showTextDocument as jest.Mock).mockResolvedValueOnce(editor);
  return editor;
}

describe("openFileAtLocation", () => {
  it("opens the workspace-relative file and selects the 1-based line", async () => {
    const editor = mockEditorWithLines(20);
    await openFileAtLocation("/ws", "notes/a.md", 5);

    expect(vscode.window.showTextDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        fsPath: expect.stringContaining("notes/a.md"),
      }),
      { preview: false },
    );
    const selection = editor.selection as vscode.Selection;
    expect(selection.anchor.line).toBe(4);
    expect(editor.revealRange).toHaveBeenCalled();
  });

  it("clamps a line number past the end of the file to the last line", async () => {
    const editor = mockEditorWithLines(3);
    await openFileAtLocation("/ws", "a.md", 99);
    expect((editor.selection as vscode.Selection).anchor.line).toBe(2);
  });

  it("treats line 0 or below as the first line", async () => {
    const editor = mockEditorWithLines(3);
    await openFileAtLocation("/ws", "a.md", 0);
    expect((editor.selection as vscode.Selection).anchor.line).toBe(0);
  });
});
