import type * as vscode from "vscode";

/** A Settings panel stub that records what the handler posts. */
export function makePanel(): {
  panel: vscode.WebviewPanel;
  posted: unknown[];
} {
  const posted: unknown[] = [];
  const panel = {
    webview: { postMessage: (m: unknown) => posted.push(m) },
  } as unknown as vscode.WebviewPanel;
  return { panel, posted };
}

/** An ExtensionContext stub with an in-memory SecretStorage. */
export function makeContextWithSecrets(): {
  context: vscode.ExtensionContext;
  secrets: Map<string, string>;
} {
  const secrets = new Map<string, string>();
  const context = {
    secrets: {
      get: async (k: string) => secrets.get(k),
      store: async (k: string, v: string) => void secrets.set(k, v),
      delete: async (k: string) => void secrets.delete(k),
    },
  } as unknown as vscode.ExtensionContext;
  return { context, secrets };
}
