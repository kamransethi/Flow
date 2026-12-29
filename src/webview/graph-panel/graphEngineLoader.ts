/**
 * On-demand loader for the lazy 2D graph engine bundle (spec 221).
 *
 * The host passes a build-versioned engine URI in `window.FLOW_GRAPH_INIT`.
 * Only the 2D/Folders canvas mounts request it; one nonce-bearing script is
 * injected per page and the load promise is shared until it settles. A failed
 * load is forgotten so Retry can inject a fresh script.
 */
import type { Graph2DEngineFactory } from "./foam/lib/graph-2d-engine-contract";

declare global {
  interface Window {
    FLOW_GRAPH_INIT?: { engineUri?: string };
    FLOW_GRAPH_ENGINE?: Graph2DEngineFactory;
  }
}

let loadPromise: Promise<Graph2DEngineFactory> | null = null;

function engineWindow(doc: Document): Window | null {
  return (doc.defaultView as Window | null) ?? null;
}

export function loadedGraphEngine(
  doc: Document = document,
): Graph2DEngineFactory | undefined {
  return engineWindow(doc)?.FLOW_GRAPH_ENGINE;
}

export function graphEngineUri(doc: Document = document): string | undefined {
  return engineWindow(doc)?.FLOW_GRAPH_INIT?.engineUri;
}

export function ensureGraphEngine(
  doc: Document = document,
): Promise<Graph2DEngineFactory> {
  const existing = loadedGraphEngine(doc);
  if (existing) return Promise.resolve(existing);
  const uri = graphEngineUri(doc);
  if (!uri) {
    return Promise.reject(
      new Error("The 2D graph engine URI was not provided."),
    );
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<Graph2DEngineFactory>((resolve, reject) => {
    const script = doc.createElement("script");
    const nonce = doc.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
    if (nonce) script.nonce = nonce;
    script.src = uri;
    script.async = true;
    script.onload = () => {
      const factory = loadedGraphEngine(doc);
      if (factory) {
        resolve(factory);
      } else {
        script.remove();
        reject(new Error("The 2D graph engine did not start."));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("The 2D graph engine could not be loaded."));
    };
    doc.head.appendChild(script);
  }).catch((error: unknown) => {
    loadPromise = null;
    throw error;
  });
  return loadPromise;
}

/** Reset cached loader state; tests only. */
export function resetGraphEngineLoaderForTest(): void {
  loadPromise = null;
}
