/**
 * Tests for imageHandlers.ts — covers the handlers with clear
 * input/output contracts.  File-system operations are mocked through
 * the vscode.workspace.fs mock.
 */

import * as vscode from "vscode";
import {
  handleResolveImageUri,
  registerImageHandlers,
} from "../../../editor/handlers/imageHandlers";
import { MessageType } from "../../../shared/messageTypes";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

beforeEach(() => jest.clearAllMocks());

// ── registration ─────────────────────────────────────────────────────────────

describe("registerImageHandlers", () => {
  it("registers RESOLVE_IMAGE_URI handler", () => {
    const router = makeRouter();
    registerImageHandlers(router as never);
    expect(router.handlers.has(MessageType.RESOLVE_IMAGE_URI)).toBe(true);
  });

  it("registers SAVE_IMAGE handler", () => {
    const router = makeRouter();
    registerImageHandlers(router as never);
    expect(router.handlers.has(MessageType.SAVE_IMAGE)).toBe(true);
  });

  it("registers GET_IMAGE_REFERENCES handler", () => {
    const router = makeRouter();
    registerImageHandlers(router as never);
    expect(router.handlers.has(MessageType.GET_IMAGE_REFERENCES)).toBe(true);
  });

  it("registers CHECK_IMAGE_RENAME handler", () => {
    const router = makeRouter();
    registerImageHandlers(router as never);
    expect(router.handlers.has(MessageType.CHECK_IMAGE_RENAME)).toBe(true);
  });

  it("registers RENAME_IMAGE handler", () => {
    const router = makeRouter();
    registerImageHandlers(router as never);
    expect(router.handlers.has(MessageType.RENAME_IMAGE)).toBe(true);
  });
});

// ── handleResolveImageUri ─────────────────────────────────────────────────────

describe("handleResolveImageUri — file document", () => {
  it("posts IMAGE_URI_RESOLVED with the webview URI for a known image", () => {
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/notes.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/notes.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
        scheme: "file",
      } as any,
      webview: {
        postMessage: jest.fn((msg: unknown) => {
          (ctx as any).sent.push(msg);
        }),
        asWebviewUri: jest.fn((uri: unknown) => ({
          toString: () => `webview-uri:${(uri as any).fsPath}`,
        })),
        cspSource: "vscode-webview:",
      } as any,
    });

    handleResolveImageUri(
      {
        type: MessageType.RESOLVE_IMAGE_URI,
        relativePath: "./images/hero.png",
        requestId: "img1",
      },
      ctx,
    );

    const [msg] = ctx.sent as any[];
    expect(msg.type).toBe(MessageType.IMAGE_URI_RESOLVED);
    expect(msg.requestId).toBe("img1");
    // webviewUri is the stringified result of asWebviewUri
    expect(msg.webviewUri).toContain("hero.png");
    expect(msg.relativePath).toBe("./images/hero.png");
  });

  it("URL-decodes percent-encoded paths before resolving", () => {
    const ctx = buildTestContext({
      document: {
        uri: vscode.Uri.file("/workspace/notes.md") as any,
        getText: jest.fn(() => ""),
        languageId: "markdown",
        fileName: "/workspace/notes.md",
        lineCount: 1,
        lineAt: jest.fn(),
        positionAt: jest.fn(),
        scheme: "file",
      } as any,
      webview: {
        postMessage: jest.fn((msg: unknown) => {
          (ctx as any).sent.push(msg);
        }),
        asWebviewUri: jest.fn((uri: unknown) => ({
          toString: () => `webview-uri:${(uri as any).fsPath}`,
        })),
        cspSource: "vscode-webview:",
      } as any,
    });

    handleResolveImageUri(
      {
        type: MessageType.RESOLVE_IMAGE_URI,
        relativePath: "./images/Hero%20Image.png",
        requestId: "img3",
      },
      ctx,
    );

    const [msg] = ctx.sent as any[];
    expect(msg.type).toBe(MessageType.IMAGE_URI_RESOLVED);
    // The webviewUri should contain the decoded filename
    expect(msg.webviewUri).toContain("Hero Image.png");
    // But relativePath is the original (un-decoded) value
    expect(msg.relativePath).toBe("./images/Hero%20Image.png");
  });
});
