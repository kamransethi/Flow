/**
 * One host-side webview shell (spec 177): the single nonce generator, CSP
 * builder and HTML document skeleton for every host-constructed webview page.
 * Panels pass their own head/body markup and CSP capabilities; the shell owns
 * `default-src 'none'`, the CSP meta tag, the charset/viewport/title and the
 * document skeleton, so no panel can ship without a policy or with a weaker
 * one.
 */

import * as vscode from "vscode";

/** The part of a VS Code webview the shell needs. */
export interface CspSourceWebview {
  readonly cspSource: string;
  asWebviewUri?(uri: vscode.Uri): { toString(): string };
}

/** Resolve a `dist/` asset to its webview URI string (plain URI in test doubles). */
export function distAssetUri(
  webview: CspSourceWebview,
  extensionUri: vscode.Uri,
  ...segments: string[]
): string {
  const uri = vscode.Uri.joinPath(extensionUri, "dist", ...segments);
  return typeof webview.asWebviewUri === "function"
    ? webview.asWebviewUri(uri).toString()
    : uri.toString();
}

/**
 * Directives beyond `default-src 'none'`. Source tokens are written exactly as
 * they appear in a CSP (`cspSource`, `data:`, `'unsafe-inline'`, ...). For
 * `styles`, `connect`, `fonts`, `images`, `media` and `manifests` the webview's
 * `cspSource` is emitted first automatically; `scripts` and `workers` list all
 * their tokens (including `cspSource` when wanted) so a panel can omit it.
 */
export interface WebviewCspOptions {
  /** Inline-script nonce; emitted as `'nonce-<nonce>'` first in script-src. */
  nonce?: string;
  /** script-src tokens after the nonce, e.g. cspSource or `'wasm-unsafe-eval'`. */
  scripts?: readonly string[];
  /** style-src tokens after the webview's cspSource. */
  styles?: readonly string[];
  /** connect-src tokens after the webview's cspSource. */
  connect?: readonly string[];
  /** font-src tokens after the webview's cspSource. */
  fonts?: readonly string[];
  /** img-src tokens after the webview's cspSource. */
  images?: readonly string[];
  /** worker-src tokens (include cspSource in the list when needed). */
  workers?: readonly string[];
  /** media-src tokens after the webview's cspSource. */
  media?: readonly string[];
  /** manifest-src tokens after the webview's cspSource. */
  manifests?: readonly string[];
  baseUri?: string;
  formAction?: string;
}

/** Generate a nonce for Content Security Policy. */
export function getNonce(): string {
  let text = "";
  const possible =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

/** Escape a value for a double-quoted HTML attribute or element text. */
export function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Build a complete Content-Security-Policy string from typed options. */
export function buildWebviewCsp(
  cspSource: string,
  options: WebviewCspOptions = {},
): string {
  const directives: string[] = ["default-src 'none'"];
  const push = (name: string, values: readonly string[]): void => {
    if (values.length > 0) directives.push(`${name} ${values.join(" ")}`);
  };
  const withSource = (tokens: readonly string[] | undefined): string[] =>
    tokens ? [cspSource, ...tokens] : [];

  push("style-src", withSource(options.styles));
  push("script-src", [
    ...(options.nonce ? [`'nonce-${options.nonce}'`] : []),
    ...(options.scripts ?? []),
  ]);
  push("img-src", withSource(options.images));
  push("media-src", withSource(options.media));
  push("font-src", withSource(options.fonts));
  push("connect-src", withSource(options.connect));
  push("worker-src", options.workers ?? []);
  push("manifest-src", withSource(options.manifests));
  if (options.baseUri) directives.push(`base-uri ${options.baseUri}`);
  if (options.formAction) directives.push(`form-action ${options.formAction}`);
  return `${directives.join("; ")};`;
}

/** The CSP `<meta>` tag; the canvas bridge injects it into a bundled page. */
export function webviewCspMeta(
  cspSource: string,
  options: WebviewCspOptions = {},
): string {
  return `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(
    buildWebviewCsp(cspSource, options),
  )}">`;
}

export interface WebviewInit {
  /** Global name assigned on `window` (for example `FLOW_PDF_INIT`). */
  global: string;
  /** Plain JSON-serialisable value; `<` is escaped so `</script>` is safe. */
  data: unknown;
}

export interface WebviewHtmlOptions {
  /** Webview whose cspSource the policy trusts. */
  webview: CspSourceWebview;
  title: string;
  body: string;
  /** Extension root; required when `assets` are listed. */
  extensionUri?: vscode.Uri;
  /** Dist-relative assets: `.css` links go in head, `.js` scripts after init. */
  assets?: readonly string[];
  /** Query value appended to resolved asset URIs (`?v=...`). */
  assetVersion?: string;
  /** `window.<global> = <escaped JSON>` script injected before `.js` assets. */
  init?: WebviewInit | readonly WebviewInit[];
  /** Markup for the rest of `<head>` (links, scripts, init data). */
  head?: string;
  /** Attributes for `<html>` (e.g. `flowHtmlAttrs(theme)`). */
  htmlAttrs?: string;
  /** Attributes for `<body>` (e.g. `flowBodyThemeAttr(theme)`). */
  bodyAttrs?: string;
  /** Nonce used by the document's scripts; emitted in script-src when set. */
  nonce?: string;
  /** CSP directives to allow beyond `default-src 'none'`. */
  csp?: WebviewCspOptions;
}

function initScripts(
  init: WebviewHtmlOptions["init"],
  nonce: string | undefined,
): string {
  const entries = init ? (Array.isArray(init) ? init : [init]) : [];
  if (entries.length === 0) return "";
  if (!nonce) throw new Error("webviewHtml: init requires a nonce");
  const assignments = entries
    .map(
      ({ global, data }) =>
        `    window.${global} = ${JSON.stringify(data).replace(/</g, "\\u003c")};`,
    )
    .join("\n");
  return `  <script nonce="${nonce}">\n${assignments}\n  </script>`;
}

/** Build a complete host-rendered webview HTML document. */
export function webviewHtml(options: WebviewHtmlOptions): string {
  const htmlAttrs = options.htmlAttrs ? ` ${options.htmlAttrs}` : "";
  const bodyAttrs = options.bodyAttrs ? ` ${options.bodyAttrs}` : "";
  const nonce = options.nonce ?? options.csp?.nonce;
  const assets = options.assets ?? [];
  const assetHref = (file: string): string => {
    if (!options.extensionUri) {
      throw new Error("webviewHtml: assets require extensionUri");
    }
    const uri = distAssetUri(
      options.webview,
      options.extensionUri,
      ...file.split("/"),
    );
    if (!options.assetVersion) return uri;
    const sep = uri.includes("?") ? "&" : "?";
    return `${uri}${sep}v=${encodeURIComponent(options.assetVersion)}`;
  };
  const headParts = [
    ...assets
      .filter((file) => file.endsWith(".css"))
      .map((file) => `  <link rel="stylesheet" href="${assetHref(file)}">`),
    ...(options.head ? [options.head] : []),
  ];
  const head = headParts.length ? `\n${headParts.join("\n")}` : "";
  const bodyParts = [options.body];
  const init = initScripts(options.init, nonce);
  if (init) bodyParts.push(init);
  for (const file of assets.filter((asset) => asset.endsWith(".js"))) {
    const src = assetHref(file);
    bodyParts.push(
      nonce
        ? `  <script nonce="${nonce}" src="${src}"></script>`
        : `  <script src="${src}"></script>`,
    );
  }
  const csp = webviewCspMeta(options.webview.cspSource, {
    ...options.csp,
    nonce,
  });
  return `<!DOCTYPE html>
<html${htmlAttrs}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${csp}
  <title>${escapeAttr(options.title)}</title>${head}
</head>
<body${bodyAttrs}>
${bodyParts.filter(Boolean).join("\n")}
</body>
</html>`;
}
