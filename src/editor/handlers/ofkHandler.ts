/**
 * OpenFlowKit host handlers (spec 168): renders `ofk` fences with the engine
 * side bundle (loaded lazily from <extension>/dist/side-bundles, ADR 0020),
 * converts Mermaid, and opens the note beside at a fence's source.
 */

import * as path from "path";
import { logWarn } from "../../core/logger";
import { loadOfkEngine, type OfkEngine } from "../../core/graph/ofkEngine";
import { toErrorMessage } from "../../shared/errorUtils";
import type { OfkRenderResult } from "../../shared/ofkTypes";
import {
  ofkSceneToExcalidraw,
  type OfkSceneInput,
} from "../../shared/ofkToExcalidraw";
import { MessageType } from "../../shared/messageTypes";
import { OFK_FENCE_OPEN, findOfkFenceRange } from "../../shared/ofkFenceInfo";
import type { HostPlugin } from "../hostPlugin";
import { postToWebview, type HandlerContext } from "../messageRouter";
import { showWarningWithActions } from "../../features/notifications";
import { openFenceOnCanvas } from "../ofkFenceCanvas";
import { revealSourceLine } from "./uiHandlers";

const SCOPE = "ofk";

export { OFK_FENCE_OPEN };

/** Longest OFK source the host will hand to the engine. */
export const OFK_MAX_SOURCE = 262144;
const TOO_LARGE = `This diagram is larger than ${OFK_MAX_SOURCE} characters; split it into smaller diagrams.`;
const tooLarge = (source: string): boolean => source.length > OFK_MAX_SOURCE;

/**
 * The first `ofk` fence in `text` whose trimmed body is `code`: its opening
 * line and body.
 */
export function findOfkFence(
  text: string,
  code: string,
): { line: number; body: string } | null {
  const found = findOfkFenceRange(text, code);
  return found ? { line: found.line, body: found.body } : null;
}

function engineGetter(getExtensionPath: () => string): () => OfkEngine {
  let engine: OfkEngine | null = null;
  return () => {
    engine ??= loadOfkEngine(
      path.join(getExtensionPath(), "dist", "side-bundles"),
    );
    return engine;
  };
}

/** Render OFK source with the shared size guard/error result (handler + file editor). */
export async function renderOfk(
  getEngine: () => OfkEngine,
  source: string,
  options: { view: string | null; theme: "light" | "dark" },
): Promise<OfkRenderResult> {
  try {
    if (tooLarge(source)) {
      throw new Error(TOO_LARGE);
    }
    return await getEngine().render(source, {
      view: options.view,
      theme: options.theme,
    });
  } catch (error) {
    logWarn(SCOPE, `Render failed: ${toErrorMessage(error)}`);
    return {
      svg: null,
      family: "",
      views: [],
      view: null,
      problems: [],
      unavailable: toErrorMessage(error),
    };
  }
}

export const plugin: HostPlugin = {
  register(router, host) {
    const getEngine = engineGetter(
      () => host.extensionContext.extensionUri.fsPath,
    );

    router.register(MessageType.OFK_RENDER, async (m, ctx: HandlerContext) => {
      const result = await renderOfk(getEngine, m.source, {
        view: m.view,
        theme: m.theme,
      });
      await postToWebview(ctx.webview, MessageType.OFK_RENDERED, {
        requestId: m.requestId,
        result,
      });
    });

    router.register(
      MessageType.OFK_CONVERT_MERMAID,
      async (m, ctx: HandlerContext) => {
        let conversion;
        try {
          if (tooLarge(m.source)) throw new Error(TOO_LARGE);
          conversion = await getEngine().convertMermaid(m.source);
        } catch (error) {
          conversion = {
            ok: false,
            losses: [],
            message: toErrorMessage(error),
          };
        }
        await postToWebview(ctx.webview, MessageType.OFK_CONVERTED, {
          requestId: m.requestId,
          conversion,
        });
      },
    );

    router.register(
      MessageType.OFK_TO_DRAWING,
      async (m, ctx: HandlerContext) => {
        let error: string | undefined;
        let json: string | null = null;
        try {
          if (tooLarge(m.source)) throw new Error(TOO_LARGE);
          const engine = getEngine();
          const scene = await engine.scene(m.source, m.view);
          if (!scene) {
            error = "This diagram has nothing to draw";
          } else {
            const rendered = await engine.render(m.source, { view: m.view });
            json = ofkSceneToExcalidraw(
              {
                document:
                  scene.document as unknown as OfkSceneInput["document"],
                pageId: scene.pageId,
              },
              { svg: rendered.svg },
            );
          }
        } catch (e) {
          error = toErrorMessage(e);
        }
        await postToWebview(ctx.webview, MessageType.OFK_DRAWING_SCENE, {
          requestId: m.requestId,
          scene: json,
          ...(error ? { error } : {}),
        });
      },
    );

    // The note itself beside the editor, at the fence (spec 170), so edits
    // and saves reach the card; same as Mermaid's "Open in text editor".
    router.register(MessageType.EDIT_OFK_SOURCE, (m, ctx) => {
      const text = ctx.document.getText();
      const line =
        findOfkFence(text, m.code)?.line ??
        Math.max(
          0,
          text.split("\n").findIndex((l) => OFK_FENCE_OPEN.test(l)),
        );
      return revealSourceLine(ctx, line);
    });

    // Spec 174 P4: open this fence as a scratch canvas beside the note. A
    // missing canvas bundle is handled by the canvas provider (one notice).
    router.register(MessageType.OFK_EDIT_ON_CANVAS, async (m, ctx) => {
      if (tooLarge(m.code)) {
        void showWarningWithActions(TOO_LARGE);
        return;
      }
      await openFenceOnCanvas({
        engine: getEngine(),
        storageUri: host.extensionContext.globalStorageUri,
        noteUri: ctx.document.uri,
        fenceText: m.code,
      });
    });
  },
};
