/**
 * Registry CLI diagram note messages: render a fenced ```d2 / ```dot block
 * and open its install page.
 */

import { MessageType } from "../../shared/messageTypes";
import type { HostPlugin } from "../hostPlugin";
import type { HandlerContext, MessageRouter } from "../messageRouter";
import { openCliDiagramDocs, replyCliDiagramRender } from "../cliDiagramHost";

export function registerCliDiagramHandlers(router: MessageRouter): void {
  router.register(MessageType.CLI_DIAGRAM_RENDER, (m, ctx: HandlerContext) =>
    replyCliDiagramRender(
      ctx.webview,
      typeof m.formatId === "string" ? m.formatId : "",
      typeof m.source === "string" ? m.source : "",
      typeof m.requestId === "string" ? m.requestId : "",
      m.recheck === true,
    ),
  );
  router.register(MessageType.CLI_DIAGRAM_OPEN_DOCS, (m) =>
    openCliDiagramDocs(typeof m.formatId === "string" ? m.formatId : ""),
  );
}

export const plugin: HostPlugin = {
  register(router) {
    registerCliDiagramHandlers(router);
  },
};
