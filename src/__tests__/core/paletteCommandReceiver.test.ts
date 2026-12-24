import { MessageType } from "../../shared/messageTypes";

jest.mock("@tiptap/suggestion", () => ({ Suggestion: jest.fn(() => ({})) }));

const post = jest.fn();
jest.mock("../../shared/messageTypes", () => ({
  ...jest.requireActual("../../shared/messageTypes"),
  postTypedMessage: (...args: unknown[]) => post(...args),
}));

async function setup() {
  const reg = await import("../../webview/core/editorCommands");
  const { dispatchHostMessage } =
    await import("../../webview/core/hostMessageRouter");
  await import("../../webview/core/paletteCommandReceiver");
  const focus = jest.fn();
  const editor = { commands: { focus } };
  const ctx = {
    getEditor: () => editor,
    vscode: { postMessage: jest.fn() },
    getCurrentFrontmatter: () => null,
  };
  const send = (id: string) =>
    dispatchHostMessage(
      { type: MessageType.RUN_EDITOR_COMMAND, id },
      ctx as never,
    );
  return { reg, send, focus, editor };
}

describe("palette command receiver", () => {
  beforeEach(() => post.mockClear());

  it("focuses the editor and runs an enabled command", async () => {
    const { reg, send, focus, editor } = await setup();
    const run = jest.fn();
    reg.registerEditorCommand({ id: "block.duplicate", run });

    expect(send("block.duplicate")).toBe(true);

    expect(focus).toHaveBeenCalled();
    expect(run).toHaveBeenCalledWith(editor, undefined);
  });

  it("shows a status message instead of running a disabled command", async () => {
    const { reg, send } = await setup();
    const run = jest.fn();
    reg.registerEditorCommand({
      id: "selection.askAi",
      isEnabled: () => false,
      run,
    });

    send("selection.askAi");

    expect(run).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledWith(
      MessageType.SHOW_STATUS,
      expect.objectContaining({ message: expect.stringContaining("Ask AI") }),
    );
  });

  it("reports an unknown id", async () => {
    const { send } = await setup();
    send("nope.nothing");
    expect(post).toHaveBeenCalledWith(
      MessageType.SHOW_STATUS,
      expect.objectContaining({ message: expect.any(String) }),
    );
  });
});
