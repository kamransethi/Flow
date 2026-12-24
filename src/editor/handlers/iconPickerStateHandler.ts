/**
 * Icon picker state handler (spec 121 C5).
 *
 * GET_ICON_PICKER_STATE and RECORD_ICON_PICK both reply with
 * ICON_PICKER_STATE carrying the recents and the remembered view per caller
 * context. Storage and validation: services/iconPickerState.ts.
 */

import type * as vscode from "vscode";
import {
  MessageType,
  type HostToWebviewPayloadMap,
} from "../../shared/messageTypes";
import type { IconPickerState } from "../../shared/iconPickerState";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import type { HostPlugin } from "../hostPlugin";
import {
  getIconPickerState,
  recordIconPick,
} from "../../services/iconPickerState";

function postState(ctx: HandlerContext, state: IconPickerState): void {
  const payload: HostToWebviewPayloadMap[typeof MessageType.ICON_PICKER_STATE] =
    state;
  void ctx.webview.postMessage({
    type: MessageType.ICON_PICKER_STATE,
    ...payload,
  });
}

export async function handleGetIconPickerState(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  postState(ctx, getIconPickerState(context));
}

export async function handleRecordIconPick(
  message: { type: string; id?: unknown; context?: unknown; view?: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const state = await recordIconPick(context, {
    id: message.id,
    context: message.context,
    view: message.view,
  });
  postState(ctx, state);
}

export function registerIconPickerStateHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.GET_ICON_PICKER_STATE, (message, ctx) =>
    handleGetIconPickerState(message, ctx, context),
  );
  router.register(MessageType.RECORD_ICON_PICK, (message, ctx) =>
    handleRecordIconPick(message, ctx, context),
  );
}

export const plugin: HostPlugin = {
  register(router, ctx) {
    registerIconPickerStateHandlers(router, ctx.extensionContext);
  },
};
