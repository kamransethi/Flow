/**
 * Image / markdown path resolution utilities for document export.
 *
 * Pure functions — no VS Code API dependency.
 *
 * @module exportPathUtils
 */

import * as path from "path";

/**
 * Resolve relative image paths in HTML to absolute paths.
 */
export function resolveHtmlImagePaths(html: string, baseDir: string): string {
  const imgRegex = /<img[^>]+src=(['"])(.*?)\1/g;

  return html.replace(imgRegex, (match, quote, url) => {
    if (
      url.startsWith("http://") ||
      url.startsWith("https://") ||
      url.startsWith("data:") ||
      url.startsWith("file://") ||
      path.isAbsolute(url)
    ) {
      return match;
    }

    try {
      url = decodeURIComponent(url);
    } catch {
      // Ignore
    }

    const absolutePath = path.join(baseDir, url);
    return match.replace(
      `src=${quote}${url}${quote}`,
      `src=${quote}${absolutePath}${quote}`,
    );
  });
}
