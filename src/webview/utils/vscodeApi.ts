declare const acquireVsCodeApi:
  (() => { postMessage(msg: unknown): void }) | undefined;

let _api: { postMessage(msg: unknown): void } | null = null;
if (typeof acquireVsCodeApi !== "undefined") {
  _api = acquireVsCodeApi();
}

export function getVscodeApi(): { postMessage(msg: unknown): void } | null {
  if (_api) return _api;
  // Fallback: test environments set window.vscode directly instead of acquireVsCodeApi
  const w = window as unknown as {
    vscode?: { postMessage(msg: unknown): void };
  };
  return w.vscode ?? null;
}

export function postVsCodeMessage(msg: unknown): void {
  getVscodeApi()?.postMessage(msg);
}

export type VsCodeApi = ReturnType<typeof getVscodeApi>;
