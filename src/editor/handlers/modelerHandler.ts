import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";
import { postToWebview } from "../../core/postToWebview";
import { logWarn } from "../../core/logger";
import type {
  HandlerContext,
  MessageRouter,
  RoutedMessage,
} from "../messageRouter";
import {
  modelerBundleUri,
  modelerFormat,
  openModelerBlockPanel,
} from "../modelerPanel";

export function registerModelerHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.MODELER_OPEN, (message, ctx) =>
    handleModelerOpen(message, ctx, context),
  );
  router.register(MessageType.MODELER_PREVIEW_REQUEST, (message, ctx) =>
    handleModelerPreviewRequest(message, ctx, context),
  );
  router.register(MessageType.MODELER_PANEL_PREVIEW, (message, ctx) =>
    handleModelerPreviewRendered(message, ctx),
  );
}

function handleModelerOpen(
  message: RoutedMessage<typeof MessageType.MODELER_OPEN>,
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): void {
  const format = modelerFormat(message.format);
  if (!format) {
    logWarn(
      "modeler",
      `No modeler is registered for diagram format "${message.format}".`,
    );
    return;
  }
  openModelerBlockPanel(format, message, ctx, context);
}

/**
 * Preview generation: no panel is opened. The main editor webview renders the
 * SVG off-screen with the modeler bundle and replies with MODELER_PANEL_PREVIEW.
 */
async function handleModelerPreviewRequest(
  message: RoutedMessage<typeof MessageType.MODELER_PREVIEW_REQUEST>,
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const format = modelerFormat(message.format);
  if (!format || !format.modeler.previewCodec) {
    logWarn(
      "modeler",
      `No modeler preview is registered for diagram format "${message.format}".`,
    );
    return;
  }
  await postToWebview(ctx.webview, MessageType.MODELER_RENDER_PREVIEW, {
    format: format.id as DiagramFormatId,
    requestId: message.requestId,
    content: message.content,
    scriptUri: modelerBundleUri(
      ctx.webview,
      context.extensionUri,
      format,
    ).toString(),
  });
}

async function handleModelerPreviewRendered(
  message: RoutedMessage<typeof MessageType.MODELER_PANEL_PREVIEW>,
  ctx: HandlerContext,
): Promise<void> {
  if (message.error) {
    logWarn(
      "modeler",
      `Preview could not be rendered for ${message.format}: ${message.error}`,
    );
  }
  await postToWebview(ctx.webview, MessageType.MODELER_PREVIEW_GENERATED, {
    format: message.format,
    requestId: message.requestId,
    svg: message.svg,
  });
}

// HostPlugin manifest — delegates to the generic register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerModelerHandlers(router, ctx.extensionContext);
  },
};
