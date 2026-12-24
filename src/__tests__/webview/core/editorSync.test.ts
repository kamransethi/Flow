jest.mock("../../../webview/utils/markdownSerialization", () => ({
  getEditorMarkdownForSync: () => "hello",
}));
jest.mock("../../../webview/core/pendingExternalWrites");

import { createEditorSync } from "../../../webview/core/editorSync";
import * as pendingExternalWrites from "../../../webview/core/pendingExternalWrites";

function makeFakeEditor(markdown: string) {
  return {
    getText: () => markdown,
    state: { doc: { content: { size: markdown.length } } },
  } as any;
}

describe("editorSync.saveDocument", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (pendingExternalWrites.flushAllPending as jest.Mock).mockResolvedValue(
      undefined,
    );
    (
      pendingExternalWrites.saveAllExternalDrafts as jest.Mock
    ).mockResolvedValue({ saved: [], failed: [] });
  });

  it("flushes and awaits external drafts before posting SAVE_AND_EDIT", async () => {
    const postMessage = jest.fn();
    const state: any = {
      editor: makeFakeEditor("hello"),
      updateTimeout: null,
      compressTables: false,
      trimBlankLines: false,
      frontmatterService: {
        getRawYaml: () => null,
        getBodySeparator: () => "",
      },
    };

    const sync = createEditorSync(state, {
      vscode: { postMessage },
      reportIssue: jest.fn(),
      showError: jest.fn(),
      log: jest.fn(),
    });

    const calls: string[] = [];
    (pendingExternalWrites.flushAllPending as jest.Mock).mockImplementation(
      async () => {
        calls.push("flush");
      },
    );
    (
      pendingExternalWrites.saveAllExternalDrafts as jest.Mock
    ).mockImplementation(async () => {
      calls.push("sidecars");
      return { saved: [], failed: [] };
    });
    postMessage.mockImplementation(() => calls.push("post"));

    await sync.saveDocument();

    expect(pendingExternalWrites.flushAllPending).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["flush", "sidecars", "post"]);
  });

  it("still saves Markdown and reports filenames when sidecars fail", async () => {
    const postMessage = jest.fn();
    (
      pendingExternalWrites.saveAllExternalDrafts as jest.Mock
    ).mockResolvedValue({
      saved: ["./ok.bpmn"],
      failed: ["./failed.dmn"],
    });
    const state: any = {
      editor: makeFakeEditor("hello"),
      updateTimeout: null,
      compressTables: false,
      trimBlankLines: false,
      frontmatterService: {
        getRawYaml: () => null,
        getBodySeparator: () => "",
      },
    };
    const sync = createEditorSync(state, {
      vscode: { postMessage },
      reportIssue: jest.fn(),
      showError: jest.fn(),
      log: jest.fn(),
    });

    await sync.saveDocument();

    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "saveAndEdit" }),
    );
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "showError",
        message: expect.stringContaining("./failed.dmn"),
      }),
    );
  });

  it("reports the sent document to onContentSent (external-change baseline)", async () => {
    const onContentSent = jest.fn();
    const state = {
      editor: makeFakeEditor("hello"),
      updateTimeout: null,
      compressTables: false,
      trimBlankLines: false,
      frontmatterService: {
        getRawYaml: () => "a: 1",
        getBodySeparator: () => "",
      },
    } as unknown as Parameters<typeof createEditorSync>[0];
    const sync = createEditorSync(state, {
      vscode: { postMessage: jest.fn() },
      reportIssue: jest.fn(),
      showError: jest.fn(),
      log: jest.fn(),
      onContentSent,
    });

    await sync.saveDocument();

    expect(onContentSent).toHaveBeenCalledWith("---\na: 1\n---\nhello");
  });
});
