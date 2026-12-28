/**
 * On-demand loader for the Mermaid global (spec 235 P0).
 *
 * `dist/mermaid.min.js` is no longer an unconditional script tag. The host
 * injects it only for notes that already contain Mermaid; later requests
 * inject it here with the page's existing CSP nonce, mirroring the modeler
 * preview relay. No URI means the real/mock module is bundled directly
 * (Playwright harness and Jest), so loading is a no-op.
 */

export interface MermaidRuntime {
  initialize(config: unknown): void;
  parse(text: string): Promise<unknown>;
  render(
    id: string,
    text: string,
  ): Promise<{ svg: string; bindFunctions?: (element: Element) => void }>;
}

declare global {
  interface Window {
    FLOW_MERMAID_URI?: string;
  }
}

let loadPromise: Promise<MermaidRuntime | undefined> | null = null;

export function loadedMermaid(): MermaidRuntime | undefined {
  return (globalThis as unknown as { mermaid?: MermaidRuntime }).mermaid;
}

function mermaidUri(doc: Document): string | undefined {
  const view = doc.defaultView as
    (Window & { FLOW_MERMAID_URI?: string }) | null;
  return view?.FLOW_MERMAID_URI;
}

/** True when Mermaid can be used now (global loaded or no script needed). */
export function hasMermaidRuntime(doc: Document = document): boolean {
  return loadedMermaid() !== undefined || !mermaidUri(doc);
}

export function ensureMermaid(
  doc: Document = document,
): Promise<MermaidRuntime | undefined> {
  const existing = loadedMermaid();
  if (existing) return Promise.resolve(existing);
  const uri = mermaidUri(doc);
  if (!uri) return Promise.resolve(undefined);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<MermaidRuntime>((resolve, reject) => {
    const script = doc.createElement("script");
    const nonce = doc.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
    if (nonce) script.nonce = nonce;
    script.src = uri;
    script.async = true;
    script.onload = () => {
      const api = loadedMermaid();
      if (api) resolve(api);
      else reject(new Error("Mermaid did not start."));
    };
    script.onerror = () => reject(new Error("Mermaid could not be loaded."));
    doc.head.appendChild(script);
  }).catch((error: unknown) => {
    loadPromise = null;
    throw error;
  });
  return loadPromise;
}

/** Reset the cached loader; tests only. */
export function resetMermaidLoaderForTest(): void {
  loadPromise = null;
}
