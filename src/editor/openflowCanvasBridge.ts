/**
 * Pure helpers of the OpenFlowKit canvas editor (spec 174): the webview HTML
 * built from the bundled `index.html`, and the correlation of agent bridge
 * requests with the canvas's results.
 */
import type {
  OfkCanvasBridgeRequest,
  OfkCanvasBridgeResult,
} from "../shared/payloads/ofkCanvasPayloads";
import {
  buildWebviewCsp,
  escapeAttr,
  webviewCspMeta,
  type WebviewCspOptions,
} from "./webviewShell";
import {
  buildOpenflowCanvasChrome,
  type OpenflowCanvasChrome,
} from "./openflowCanvasChrome";

export type { OpenflowCanvasChrome } from "./openflowCanvasChrome";

/** How long an agent bridge request waits for the canvas's result. */
export const OFK_AGENT_REQUEST_TIMEOUT_MS = 30_000;

function canvasCspOptions(cspSource: string): WebviewCspOptions {
  return {
    scripts: [cspSource, "'wasm-unsafe-eval'"],
    styles: ["'unsafe-inline'"],
    images: ["data:", "blob:"],
    fonts: ["data:"],
    workers: [cspSource, "blob:"],
    connect: ["data:"],
    manifests: [],
  };
}

/** The CSP of the canvas webview. */
export function buildOpenflowCanvasCsp(
  cspSource: string,
  nonce?: string,
): string {
  return buildWebviewCsp(cspSource, {
    ...canvasCspOptions(cspSource),
    ...(nonce ? { nonce } : {}),
  });
}

/**
 * The bundled `index.html` with a `<base>` (so its relative asset paths load
 * from `baseHref`, which must be the webview URI of dist/ofk-canvas) and the
 * CSP `<meta>` injected right after `<head>`. With `chrome`, Flow's flat top
 * bar is wrapped around the (otherwise untouched) library canvas.
 */
export function buildOpenflowCanvasHtml(
  indexHtml: string,
  baseHref: string,
  cspSource: string,
  chrome?: OpenflowCanvasChrome,
): string {
  const href = baseHref.endsWith("/") ? baseHref : `${baseHref}/`;
  const inject =
    `<base href="${escapeAttr(href)}">` +
    webviewCspMeta(
      cspSource,
      chrome
        ? { ...canvasCspOptions(cspSource), nonce: chrome.nonce }
        : canvasCspOptions(cspSource),
    );
  const chromeParts = chrome ? buildOpenflowCanvasChrome(chrome) : null;
  const headInject = chromeParts
    ? `${inject}<style>${chromeParts.css}</style>${chromeParts.script}`
    : inject;
  let out = /<head[^>]*>/i.test(indexHtml)
    ? indexHtml.replace(/<head[^>]*>/i, (head) => `${head}${headInject}`)
    : `${headInject}${indexHtml}`;
  if (chromeParts && /<body[^>]*>/i.test(out)) {
    out = out.replace(
      /<body[^>]*>/i,
      (body) => `${body}
${chromeParts.markup}`,
    );
  }
  return out;
}

interface Pending {
  readonly resolve: (result: OfkCanvasBridgeResult) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/** Correlates agent requests with canvas results by `request.id`. */
export class AgentRequestBroker {
  private readonly pending = new Map<string, Pending>();

  /**
   * Posts `request` through `post` and resolves with the canvas's result. A
   * missing answer resolves (never rejects) with `{ ok: false, error }` after
   * `timeoutMs`, or at once when the post fails.
   */
  request(
    request: OfkCanvasBridgeRequest,
    post: (request: OfkCanvasBridgeRequest) => Thenable<boolean>,
    timeoutMs: number = OFK_AGENT_REQUEST_TIMEOUT_MS,
  ): Promise<OfkCanvasBridgeResult> {
    return new Promise((resolve) => {
      const settle = (result: OfkCanvasBridgeResult) => {
        const entry = this.pending.get(request.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.pending.delete(request.id);
        resolve(result);
      };
      const timer = setTimeout(
        () =>
          settle({
            id: request.id,
            ok: false,
            error: `The canvas did not answer within ${Math.round(timeoutMs / 1000)}s`,
          }),
        timeoutMs,
      );
      this.pending.set(request.id, { resolve, timer });
      Promise.resolve(post(request)).then(
        (delivered) => {
          if (!delivered) {
            settle({
              id: request.id,
              ok: false,
              error: "The canvas is closed",
            });
          }
        },
        () =>
          settle({ id: request.id, ok: false, error: "The canvas is closed" }),
      );
    });
  }

  /** Delivers a canvas result; false when no request is waiting for it. */
  resolve(result: OfkCanvasBridgeResult): boolean {
    const entry = this.pending.get(result.id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this.pending.delete(result.id);
    entry.resolve(result);
    return true;
  }

  /** Fails every waiting request (the canvas went away). */
  failAll(error: string): void {
    for (const [id, entry] of [...this.pending]) {
      clearTimeout(entry.timer);
      this.pending.delete(id);
      entry.resolve({ id, ok: false, error });
    }
  }
}
