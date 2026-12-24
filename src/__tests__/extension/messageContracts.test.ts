/**
 * Message contract tests — verify wire-format strings and payload shapes for the
 * top 20 most-used MessageType entries so any rename or payload change is caught
 * at the type level AND at runtime.
 *
 * Strategy: these tests are intentionally redundant with TypeScript types. They
 * protect against the case where someone changes a const value string (changing
 * the wire format) without realising dependent code still sends the old string.
 */
import {
  MessageType,
  type WebviewToHostPayloadMap,
  type HostToWebviewPayloadMap,
} from "../../shared/messageTypes";

// ── Wire-format strings ────────────────────────────────────────────────────────

describe("MessageType wire-format strings (webview→host)", () => {
  const cases: Array<[keyof typeof MessageType, string]> = [
    ["READY", "ready"],
    ["UPDATE", "update"],
    ["EDIT", "edit"],
    ["SAVE", "save"],
    ["SAVE_AND_EDIT", "saveAndEdit"],
    ["SAVED", "saved"],
    ["SELECTION_CHANGE", "selectionChange"],
    ["OUTLINE_UPDATED", "outlineUpdated"],
    ["WIKILINK_DIFF", "wikilinkDiff"],
    ["WEBVIEW_LOG", "webviewLog"],
    ["SHOW_ERROR", "showError"],
    ["SHOW_INFO", "showInfo"],
    ["OPEN_EXTERNAL_LINK", "openExternalLink"],
    ["OPEN_FILE_LINK", "openFileLink"],
    ["EXPORT_DOCUMENT", "exportDocument"],
    ["RESOLVE_IMAGE_URI", "resolveImageUri"],
    ["GET_GIT_DIFF", "git.getDiff"],
    ["SETTINGS_UPDATE", "settingsUpdate"],
  ];

  test.each(cases)("MessageType.%s === %s", (key, expected) => {
    expect(MessageType[key]).toBe(expected);
  });
});

describe("MessageType wire-format strings (host→webview)", () => {
  const cases: Array<[keyof typeof MessageType, string]> = [
    ["UPDATE", "update"],
    ["SAVED", "saved"],
    ["SETTINGS_UPDATE", "settingsUpdate"],
    ["NAVIGATION_CONTEXT_RESULT", "navigationContextResult"],
    ["NAVIGATION_SEARCH_RESULT", "navigationSearchResult"],
    ["WORKSPACE_FILES_RESULT", "workspaceFilesResult"],
    ["MARKDOWN_FILES_RESULT", "markdownFilesResult"],
    ["GIT_HISTORY_RESULT", "git.historyResult"],
    ["GIT_DIFF_RESULT", "git.diffResult"],
    ["FRONTMATTER_VALIDATE", "frontmatterValidate"],
    ["IMAGE_URI_RESOLVED", "imageUriResolved"],
    ["EXPORT_RESULT", "exportResult"],
    ["INSERT_EMOJI", "insertEmoji"],
  ];

  test.each(cases)("MessageType.%s === %s", (key, expected) => {
    expect(MessageType[key]).toBe(expected);
  });
});

// ── Payload shape guards ───────────────────────────────────────────────────────
// These build valid minimal objects and assert they satisfy the typed map.
// TypeScript will reject this file at compile time if a shape is wrong.

describe("WebviewToHostPayloadMap shapes compile correctly", () => {
  test("EDIT payload has content string", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.EDIT] = {
      content: "# Hello",
    };
    expect(typeof p.content).toBe("string");
  });

  test("SAVE_AND_EDIT payload has content and requestId", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.SAVE_AND_EDIT] = {
      content: "# Hi",
      requestId: "abc-123",
    };
    expect(p.requestId).toBe("abc-123");
  });

  test("SELECTION_CHANGE payload has pos/from/to numbers", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.SELECTION_CHANGE] = {
      pos: 10,
      from: 5,
      to: 15,
    };
    expect(p.from).toBeLessThan(p.to);
  });

  test("SELECTION_CHANGE allows optional selectedText", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.SELECTION_CHANGE] = {
      pos: 0,
      from: 0,
      to: 5,
      selectedText: "hello",
    };
    expect(p.selectedText).toBe("hello");
  });

  test("WEBVIEW_LOG payload has level union and message", () => {
    const levels: Array<
      WebviewToHostPayloadMap[typeof MessageType.WEBVIEW_LOG]["level"]
    > = ["error", "warn", "info"];
    for (const level of levels) {
      const p: WebviewToHostPayloadMap[typeof MessageType.WEBVIEW_LOG] = {
        level,
        message: "test",
      };
      expect(["error", "warn", "info"]).toContain(p.level);
    }
  });

  test("WIKILINK_DIFF payload has added/removed string arrays", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.WIKILINK_DIFF] = {
      added: ["note-a", "note-b"],
      removed: ["note-c"],
    };
    expect(Array.isArray(p.added)).toBe(true);
    expect(Array.isArray(p.removed)).toBe(true);
  });

  test("OPEN_EXTERNAL_LINK payload has url string", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.OPEN_EXTERNAL_LINK] = {
      url: "https://example.com",
    };
    expect(p.url).toMatch(/^https?:\/\//);
  });

  test("RESOLVE_IMAGE_URI payload has relativePath and requestId", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.RESOLVE_IMAGE_URI] = {
      relativePath: "./img.png",
      requestId: "req-1",
    };
    expect(p.requestId).toBeDefined();
  });

  test("GET_GIT_DIFF payload has commitHash", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.GET_GIT_DIFF] = {
      commitHash: "abc1234",
    };
    expect(p.commitHash).toHaveLength(7);
  });

  test("EXPORT_DOCUMENT payload has format and document fields", () => {
    const p: WebviewToHostPayloadMap[typeof MessageType.EXPORT_DOCUMENT] = {
      format: "pdf",
      doc: { type: "doc", content: [] },
      assets: [],
      localImages: [],
      title: "Test Document",
      frontmatter: {},
      sourceFilePath: "/workspace/test.md",
    };
    expect(p.format).toBe("pdf");
    expect(p.doc).toBeDefined();
  });
});

describe("HostToWebviewPayloadMap shapes compile correctly", () => {
  test("UPDATE payload has content string", () => {
    const p: HostToWebviewPayloadMap[typeof MessageType.UPDATE] = {
      content: "# Doc",
    };
    expect(typeof p.content).toBe("string");
  });

  test("UPDATE allows optional initialLoad flag", () => {
    const p: HostToWebviewPayloadMap[typeof MessageType.UPDATE] = {
      content: "",
      initialLoad: true,
    };
    expect(p.initialLoad).toBe(true);
  });

  test("SAVED payload has success bool", () => {
    const ok: HostToWebviewPayloadMap[typeof MessageType.SAVED] = {
      success: true,
    };
    const fail: HostToWebviewPayloadMap[typeof MessageType.SAVED] = {
      success: false,
      requestId: "req-2",
    };
    expect(ok.success).toBe(true);
    expect(fail.requestId).toBe("req-2");
  });

  test("IMAGE_URI_RESOLVED payload has src, uri, requestId", () => {
    const p: HostToWebviewPayloadMap[typeof MessageType.IMAGE_URI_RESOLVED] = {
      src: "./img.png",
      uri: "vscode-webview://123/img.png",
      requestId: "req-3",
    };
    expect(p.uri).toContain("vscode-webview");
  });

  test("EXPORT_RESULT payload discriminates success vs failure", () => {
    const ok: HostToWebviewPayloadMap[typeof MessageType.EXPORT_RESULT] = {
      success: true,
      path: "/out/file.pdf",
    };
    const fail: HostToWebviewPayloadMap[typeof MessageType.EXPORT_RESULT] = {
      success: false,
      error: "export failed",
    };
    expect(ok.path).toBeDefined();
    expect(fail.error).toBeDefined();
  });

  test("INSERT_EMOJI payload has emoji string", () => {
    const p: HostToWebviewPayloadMap[typeof MessageType.INSERT_EMOJI] = {
      emoji: "🎉",
    };
    expect(p.emoji).toBe("🎉");
  });

  test("GIT_DIFF_RESULT payload has original, modified and commitHash", () => {
    const p: HostToWebviewPayloadMap[typeof MessageType.GIT_DIFF_RESULT] = {
      original: "before content",
      modified: "after content",
      commitHash: "abc1234",
    };
    expect(p.commitHash).toBe("abc1234");
  });

  test("NAVIGATION_SEARCH_RESULT payload has requestId and results array", () => {
    const p: HostToWebviewPayloadMap[typeof MessageType.NAVIGATION_SEARCH_RESULT] =
      {
        requestId: "r1",
        results: [{ id: 1 }, { id: 2 }],
      };
    expect(p.results).toHaveLength(2);
  });
});

// ── Cross-cutting invariants ───────────────────────────────────────────────────

describe("MessageType object invariants", () => {
  test("all values are non-empty strings", () => {
    for (const [, value] of Object.entries(MessageType)) {
      expect(typeof value).toBe("string");
      expect((value as string).length).toBeGreaterThan(0);
    }
  });

  test("no two keys share the same wire-format string", () => {
    const values = Object.values(MessageType);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  test("all wire-format strings are camelCase or dot-separated camelCase", () => {
    const camelOrDot = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;
    // The OpenFlowKit canvas bundle (scripts/ofk-canvas) speaks fixed
    // OFK_CANVAS_* strings it cannot import from here (spec 174).
    const canvasWire = /^OFK_CANVAS_[A-Z_]+$/;
    const violations = Object.entries(MessageType)
      .filter(
        ([, value]) =>
          !camelOrDot.test(value as string) &&
          !canvasWire.test(value as string),
      )
      .map(([k, v]) => `${k}="${v}"`);
    expect(violations).toEqual([]);
  });
});
