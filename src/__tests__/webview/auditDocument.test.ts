/**
 * @jest-environment jsdom
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { CustomImage } from "../../webview/extensions/customImage";
import {
  runAudit,
  handleAuditCheckResult,
  handleAuditPickFileResult,
} from "../../webview/core/auditDocument";
import { MessageType } from "../../shared/messageTypes";

describe("Audit Document Feature", () => {
  let editor: Editor;
  let mockVscodeApi: any;

  beforeEach(() => {
    document.body.innerHTML = '<div id="editor"></div>';

    // Mock VS Code API for tests
    mockVscodeApi = {
      postMessage: jest.fn(),
    };
    (window as any).vscode = mockVscodeApi;

    editor = new Editor({
      element: document.getElementById("editor") as HTMLElement,
      extensions: [
        StarterKit,
        CustomImage,
        Markdown.configure({
          markedOptions: {
            gfm: true,
            breaks: true,
          },
        }),
      ],
      content: "<p>Test content</p>",
    });
  });

  afterEach(() => {
    if (editor) {
      editor.destroy();
    }
    delete (window as any).vscode;
    jest.clearAllMocks();
  });

  it("should detect image with no source", async () => {
    editor.commands.setContent("![]()", { contentType: "markdown" });
    const results = await runAudit(editor);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      type: "image",
      message: "Image has no source path.",
      target: "",
    });
    expect(typeof results[0].pos).toBe("number");
    expect(results[0].nodeSize).toBeGreaterThan(0);
  });

  it("should detect broken local image file", async () => {
    editor.commands.setContent("![alt text](missing-image.png)", {
      contentType: "markdown",
    });

    mockVscodeApi.postMessage.mockImplementation((message: any) => {
      if (message.type === "auditCheckFile") {
        setTimeout(() => {
          import("../../webview/core/auditDocument").then(
            ({ handleAuditCheckResult }) => {
              handleAuditCheckResult(message.requestId, false, [
                "similar-image.png",
              ]);
            },
          );
        }, 10);
      }
    });

    const results = await runAudit(editor);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      type: "image",
      message: "Image file not found: missing-image.png",
      target: "missing-image.png",
      suggestions: ["similar-image.png"],
    });
  });

  it("should detect broken local file link", async () => {
    editor.commands.setContent("[link text](missing-file.md)", {
      contentType: "markdown",
    });

    mockVscodeApi.postMessage.mockImplementation((message: any) => {
      if (message.type === "auditCheckFile") {
        setTimeout(() => {
          import("../../webview/core/auditDocument").then(
            ({ handleAuditCheckResult }) => {
              handleAuditCheckResult(message.requestId, false);
            },
          );
        }, 10);
      }
    });

    const results = await runAudit(editor);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      type: "link",
      message: "Linked file not found: missing-file.md",
      target: "missing-file.md",
    });
  });

  it("should detect broken heading anchor", async () => {
    editor.commands.setContent(
      "# Existing Heading\n\n[link](#missing-heading)",
      {
        contentType: "markdown",
      },
    );

    const results = await runAudit(editor);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      type: "heading",
      message: "Heading anchor not found: #missing-heading",
      target: "missing-heading",
    });
  });

  it("should not report issues for valid heading anchor", async () => {
    editor.commands.setContent(
      "# Existing Heading\n\n[link](#existing-heading)",
      {
        contentType: "markdown",
      },
    );

    const results = await runAudit(editor);

    expect(results).toHaveLength(0);
  });

  it("does not check remote image or link URLs", async () => {
    editor.commands.setContent(
      "![alt](https://example.com/a.png)\n\n[page](https://example.com/page) and [mail](mailto:a@b.co)",
      { contentType: "markdown" },
    );

    const results = await runAudit(editor);

    expect(results).toHaveLength(0);
    expect(mockVscodeApi.postMessage).not.toHaveBeenCalled();
  });

  it("treats a missing host reply as unknown, not missing", async () => {
    jest.useFakeTimers();
    try {
      editor.commands.setContent("![alt](./media/a.png)\n\n[doc](./b.md)", {
        contentType: "markdown",
      });

      const pending = runAudit(editor);
      await jest.advanceTimersByTimeAsync(5000);

      expect(await pending).toEqual([]);
      expect(mockVscodeApi.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: MessageType.AUDIT_CHECK_FILE }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("reports no issues for an <img> and https links when the host finds the file", async () => {
    editor.commands.setContent(
      '<img src="./media/tab-panel.png" alt="Tab panel">\n\n[Docs](https://example.com/docs) and ![badge](https://img.shields.io/x.svg)',
      { contentType: "markdown" },
    );
    const checked: string[] = [];
    mockVscodeApi.postMessage.mockImplementation((message: any) => {
      if (message.type === MessageType.AUDIT_CHECK_FILE) {
        checked.push(message.path);
        setTimeout(() => handleAuditCheckResult(message.requestId, true), 0);
      }
    });

    const results = await runAudit(editor);

    expect(results).toEqual([]);
    expect(checked.every((p) => !p.startsWith("http"))).toBe(true);
  });

  it("checks the markdown path, not the resolved webview URI, for images", async () => {
    editor.commands.setContent("![alt](./media/a.png)", {
      contentType: "markdown",
    });
    editor.commands.updateAttributes("image", {
      src: "vscode-webview://abc/media/a.png",
      "markdown-src": "./media/a.png",
    });
    mockVscodeApi.postMessage.mockImplementation((message: any) => {
      if (message.type === MessageType.AUDIT_CHECK_FILE) {
        expect(message.path).toBe("./media/a.png");
        setTimeout(() => handleAuditCheckResult(message.requestId, true), 0);
      }
    });

    await runAudit(editor);

    expect(mockVscodeApi.postMessage).toHaveBeenCalledTimes(1);
  });

  it("should handle multiple issues in document", async () => {
    editor.commands.setContent(
      `# Heading One

![broken image](missing.png)

[broken link](missing.md)

[broken anchor](#missing)`,
      { contentType: "markdown" },
    );

    mockVscodeApi.postMessage.mockImplementation((message: any) => {
      if (message.type === MessageType.AUDIT_CHECK_FILE) {
        setTimeout(() => handleAuditCheckResult(message.requestId, false), 0);
      }
    });

    const results = await runAudit(editor);

    expect(results).toHaveLength(3);
    const types = results.map((r) => r.type).sort();
    expect(types).toEqual(["heading", "image", "link"]);
  });

  it("should return empty array for document with no issues", async () => {
    editor.commands.setContent(
      "# Heading\n\n[valid link](#heading)\n\nNormal text",
      {
        contentType: "markdown",
      },
    );

    const results = await runAudit(editor);

    expect(results).toHaveLength(0);
  });

  // ── NEW TEST: auditPickFile roundtrip ─────────────────────────────────────

  it("handleAuditPickFileResult resolves the pending pick-file callback", async () => {
    // We manually call handleAuditPickFileResult to simulate extension response
    // This tests the callback registration/resolution logic without actually
    // opening a file picker (that happens in the extension host).
    const { requestFilePickerForIssue } =
      await import("../../webview/core/auditDocument");

    // postMessage is already mocked via mockVscodeApi
    let resolvedPath: string | null = null;
    const pickPromise = requestFilePickerForIssue("image").then((path) => {
      resolvedPath = path;
    });

    // Extension replies with a selected path
    const requestId = (mockVscodeApi.postMessage.mock.calls[0][0] as any)
      .requestId as string;
    handleAuditPickFileResult(requestId, "./images/new-image.png");

    await pickPromise;
    expect(resolvedPath).toBe("./images/new-image.png");
  });
});
