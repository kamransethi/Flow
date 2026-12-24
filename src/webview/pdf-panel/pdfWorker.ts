/**
 * Starts the pdf.js worker from a blob built in the page.
 *
 * pdf.js normally wraps a cross-origin `workerSrc` in a blob that `import()`s
 * it. In a VS Code webview that import runs inside the worker, where VS Code's
 * resource service worker does not apply, so the request goes to the (not
 * reachable) `vscode-cdn.net` origin and hangs for ~30s before pdf.js gives up
 * and parses on the main thread. `fetch` from the page does go through the
 * service worker, so fetch the script here and hand pdf.js a ready worker.
 * The worker bundle has no imports, so a blob URL is enough.
 */

import { pdfjsLib } from "./pdfjsGlobal";

type PdfWorker = InstanceType<typeof pdfjsLib.PDFWorker>;

let shared: { worker: Worker; url: string; pdfWorker: PdfWorker } | null = null;
let pending: Promise<PdfWorker | undefined> | null = null;

/** Resolves to undefined when the worker cannot be created; callers fall back to pdf.js's default. */
export function getPdfWorker(
  workerSrc: string,
): Promise<PdfWorker | undefined> {
  pending ??= create(workerSrc).catch((err) => {
    console.warn("[Flow] PDF worker blob setup failed:", err);
    pending = null;
    return undefined;
  });
  return pending;
}

async function create(workerSrc: string): Promise<PdfWorker> {
  const response = await fetch(workerSrc);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const source = await response.text();
  const url = URL.createObjectURL(
    new Blob([source], { type: "text/javascript" }),
  );
  const worker = new Worker(url, { type: "module", name: "pdfjs" });
  const pdfWorker = new pdfjsLib.PDFWorker({
    // pdf.js types declare `port` as null; it accepts a Worker.
    port: worker as never,
  });
  shared = { worker, url, pdfWorker };
  return pdfWorker;
}

export function disposePdfWorker(): void {
  if (!shared) return;
  shared.pdfWorker.destroy();
  shared.worker.terminate();
  URL.revokeObjectURL(shared.url);
  shared = null;
  pending = null;
}
