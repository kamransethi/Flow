/**
 * Stable build-versioned token for webview assets (spec 235 P0).
 *
 * `Date.now()` per tab defeated the cache on every open. The token changes
 * only when the extension version or the compiled build date changes.
 */

declare const __BUILD_DATE__: string | undefined;

export function webviewAssetVersion(
  extensionVersion?: string,
  buildDate?: string,
): string {
  const version = extensionVersion || "0.0.0";
  const date =
    buildDate ??
    (typeof __BUILD_DATE__ === "undefined" ? "dev" : __BUILD_DATE__);
  return encodeURIComponent(`${version}-${date}`);
}
