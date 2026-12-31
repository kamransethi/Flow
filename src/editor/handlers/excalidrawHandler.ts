/**
 * Drawing Handler
 *
 * Opens a full-screen VS Code WebviewPanel when the user double-clicks a
 * drawing block in the TipTap editor. The panel loads the React-based
 * drawing editor (dist/drawing-panel.js).
 * On save it posts the saved drawing back to the main editor webview.
 */

import * as vscode from "vscode";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";
import { postToWebview } from "../../core/postToWebview";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import { panelSaveCancelHandler } from "../panelDispatcher";
import { openFlowPanel } from "../flowPanel";
import { flowBodyThemeAttr, flowHtmlAttrs } from "../../shared/flowThemeHtml";
import { getExtensionConfig } from "../../config/extensionConfig";
import { logWarn } from "../../core/logger";
import { distAssetUri, getNonce, webviewHtml } from "../webviewShell";
import { renderExcalidrawSvg } from "../../shared/excalidrawSvgFallback";
import { withExcalidrawSvgPreview } from "../../shared/excalidrawSnapshot";
import { applyFenceContent, isValidFenceOrigin } from "../diagramFenceApply";

export function registerExcalidrawHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.OPEN_EXCALIDRAW_EDITOR, (message, ctx) =>
    handleOpenExcalidrawEditor(message, ctx, context),
  );
  router.register(MessageType.GENERATE_EXCALIDRAW_PREVIEW, (message, ctx) =>
    handleGenerateExcalidrawPreview(message, ctx),
  );
}

/**
 * Renders previews for drawings without a saved __svgPreview (for example an
 * external .excalidraw file written by a tool) so they don't show "No preview
 * yet". Uses the DOM-free renderer: Excalidraw's own exportToSvg needs a
 * browser DOM and fails to load under Node in the extension host, so trying it
 * first only filled the Output channel with a warning on every preview.
 */
function generateSvg(json: string): string {
  const data = JSON.parse(json) as Parameters<typeof renderExcalidrawSvg>[0];
  return renderExcalidrawSvg(data) ?? "";
}

async function handleGenerateExcalidrawPreview(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const requestId = message.requestId as string;
  const json = (message.json as string) ?? "";
  try {
    const svg = generateSvg(json);
    await postToWebview(ctx.webview, MessageType.EXCALIDRAW_PREVIEW_GENERATED, {
      requestId,
      svg,
    });
  } catch (error) {
    logWarn(
      "drawing",
      `Failed to generate the drawing preview: ${error instanceof Error ? error.message : String(error)}`,
    );
    await postToWebview(ctx.webview, MessageType.EXCALIDRAW_PREVIEW_GENERATED, {
      requestId,
      svg: "",
    });
  }
}

async function handleOpenExcalidrawEditor(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const requestId = message.requestId as string;
  const snapshot = (message.snapshot as string) ?? "";
  const mermaidSource = message.mermaidSource as string | undefined;
  const origin = message.origin;
  const fenceOrigin = isValidFenceOrigin(origin) ? origin : null;
  const isConversion = typeof mermaidSource === "string";
  if (!isConversion && !fenceOrigin) {
    logWarn(
      "drawing",
      "Ignored drawing open request without a note fence location.",
    );
    return;
  }
  const { theme, themePreset } = getExtensionConfig();

  const panelTitle = drawingPanelTitle(ctx.document.uri.fsPath);
  let applying = false;
  let disposed = false;
  const panel = openFlowPanel(
    "flowDrawing",
    panelTitle,
    // Mermaid conversion replies to the note webview, so it stays beside the
    // note. Normal block edits apply host-side in the active column at full size.
    isConversion ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
    context.extensionUri,
    {
      document: ctx.document,
      onMessage: panelSaveCancelHandler<{
        type: string;
        snapshot?: string;
        svg?: string;
        requestId?: string;
      }>({
        saveType: MessageType.EXCALIDRAW_PANEL_SAVE,
        cancelType: MessageType.EXCALIDRAW_PANEL_CANCEL,
        onSave: async (msg) => {
          if (applying) return;
          applying = true;
          const replyId = msg.requestId ?? requestId;
          try {
            if (isConversion) {
              await postToWebview(ctx.webview, MessageType.EXCALIDRAW_SAVED, {
                requestId: replyId,
                snapshot: msg.snapshot ?? "",
                ...(msg.svg !== undefined ? { svg: msg.svg } : {}),
              });
              panel.dispose();
              return;
            }
            if (!fenceOrigin) return;
            const content = withExcalidrawSvgPreview(
              msg.snapshot ?? "",
              msg.svg,
            );
            const result = await applyFenceContent(
              ctx.document,
              "drawing",
              fenceOrigin,
              content,
            );
            if (result.ok) {
              panel.dispose();
              return;
            }
            await postApplyError(replyId, result.error);
          } catch (error) {
            logWarn(
              "drawing",
              `Could not apply the drawing: ${error instanceof Error ? error.message : String(error)}`,
            );
            await postApplyError(
              replyId,
              "The drawing could not be applied. Nothing was saved.",
            );
          } finally {
            applying = false;
          }
        },
        onCancel: () => panel.dispose(),
      }),
    },
  );
  const panelWebview = panel.webview;
  panel.onDidDispose(() => {
    disposed = true;
  });
  const postApplyError = async (
    replyId: string,
    errorText: string,
  ): Promise<void> => {
    if (disposed) return;
    try {
      await postToWebview(
        panelWebview,
        MessageType.EXCALIDRAW_PANEL_SAVE_RESULT,
        { requestId: replyId, ok: false, error: errorText },
      );
    } catch (error) {
      logWarn(
        "drawing",
        `Could not report the drawing apply failure: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  panel.webview.html = buildDrawingPanelHtml(
    panel.webview,
    context.extensionUri,
    { snapshot, mermaidSource, requestId, theme, mode: "block" },
    panelTitle,
    themePreset,
  );
}

// ── Panel HTML ────────────────────────────────────────────────────────────────

/** Panel name; tabs read "Drawing — <file>" (UX review P-23). */
export const DRAWING_PANEL_NAME = "Drawing";

export function drawingPanelTitle(fsPath: string): string {
  return `${DRAWING_PANEL_NAME} \u2014 ${path.basename(fsPath)}`;
}

export interface DrawingPanelInit {
  snapshot: string;
  mermaidSource?: string;
  requestId: string;
  theme: string;
  /** "file": .excalidraw custom editor (VS Code save); "block": opened from a note. */
  mode: "file" | "block";
}

/** Webview HTML for the drawing panel, shared by the note panel and the file editor. */
export function buildDrawingPanelHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  init: DrawingPanelInit,
  title: string,
  preset: unknown = "flow",
): string {
  const nonce = getNonce();
  const cspSource = webview.cspSource;
  // Base URI for self-hosted drawing editor fonts
  const assetPath = `${distAssetUri(webview, extensionUri, "excalidraw-assets")}/`;

  return webviewHtml({
    webview,
    title,
    extensionUri,
    assets: ["webview.css", "drawing-panel.css", "drawing-panel.js"],
    init: [
      { global: "EXCALIDRAW_ASSET_PATH", data: assetPath },
      { global: "FLOW_EXCALIDRAW_INIT", data: init },
    ],
    htmlAttrs: flowHtmlAttrs(init.theme, preset),
    bodyAttrs: flowBodyThemeAttr(init.theme, preset),
    nonce,
    csp: {
      styles: ["'unsafe-inline'"],
      scripts: [cspSource, "'wasm-unsafe-eval'"],
      workers: ["blob:"],
      fonts: ["data:"],
      images: ["data:", "blob:"],
      connect: [],
    },
    body: `  <div id="root"></div>`,
  });
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerExcalidrawHandlers(router, ctx.extensionContext);
  },
};
