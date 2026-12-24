/** @jest-environment node */
import * as vscode from "vscode";
import {
  UNWRAP_PARAGRAPHS_COMMAND,
  registerUnwrapParagraphsCommand,
} from "../../features/unwrapParagraphsCommand";

type Handler = (uri?: vscode.Uri, selected?: vscode.Uri[]) => Promise<void>;

function docOf(text: string) {
  return {
    getText: () => text,
    positionAt: (offset: number) => new vscode.Position(0, offset),
    save: jest.fn(async () => true),
  };
}

function setup(files: Record<string, string>) {
  const docs: Record<string, ReturnType<typeof docOf>> = {};
  for (const [path, text] of Object.entries(files)) docs[path] = docOf(text);
  (vscode.workspace.openTextDocument as jest.Mock).mockImplementation(
    async (uri: { fsPath: string }) => docs[uri.fsPath],
  );
  const handlers = new Map<string, Handler>();
  jest.spyOn(vscode.commands, "registerCommand").mockImplementation(((
    id: string,
    fn: Handler,
  ) => {
    handlers.set(id, fn);
    return { dispose: jest.fn() };
  }) as never);
  const context = { subscriptions: [] } as unknown as vscode.ExtensionContext;
  registerUnwrapParagraphsCommand(context);
  return { run: handlers.get(UNWRAP_PARAGRAPHS_COMMAND) as Handler, docs };
}

const uri = (fsPath: string) => ({ fsPath }) as vscode.Uri;

describe("registerUnwrapParagraphsCommand (spec 150)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    (vscode.workspace.applyEdit as jest.Mock).mockClear();
    (vscode.window.showInformationMessage as jest.Mock).mockClear();
  });

  it("registers flow.unwrapParagraphs", () => {
    const { run } = setup({});
    expect(run).toBeInstanceOf(Function);
  });

  it("rewrites a right-clicked file and saves it", async () => {
    const { run, docs } = setup({ "/w/a.md": "one\ntwo\n" });
    await run(uri("/w/a.md"));
    const edit = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
    expect(edit.replaces).toHaveLength(1);
    expect(edit.replaces[0].text).toBe("one two\n");
    expect(docs["/w/a.md"].save).toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining("1 paragraph"),
    );
  });

  it("handles every selected file and skips non-Markdown files", async () => {
    const { run } = setup({
      "/w/a.md": "a\nb\n",
      "/w/b.markdown": "c\nd\n",
      "/w/c.txt": "e\nf\n",
    });
    await run(uri("/w/a.md"), [
      uri("/w/a.md"),
      uri("/w/b.markdown"),
      uri("/w/c.txt"),
    ]);
    expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(2);
  });

  it("does not write a file that has nothing to unwrap", async () => {
    const { run, docs } = setup({ "/w/a.md": "already one line\n" });
    await run(uri("/w/a.md"));
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
    expect(docs["/w/a.md"].save).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      expect.stringContaining("Nothing to unwrap"),
    );
  });
});
