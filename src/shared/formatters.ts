/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

/**
 * Transforms "KNOWN_ISSUES.md" -> "KNOWN ISSUES (.md)"
 * Transforms "api_specification.ts" -> "Api Specification (.ts)"
 * Used for consistent file link display across the editor and slash commands.
 *
 * @param fileName The raw filename to format
 * @returns A friendly display name with the extension in parentheses, lowercase and dot-prefixed
 */
export const formatLinkDisplay = (fileName: string): string => {
  if (!fileName) return "";

  const parts = fileName.split(".");
  if (parts.length === 1) {
    return fileName
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  const ext = parts.pop()?.toLowerCase() || "";
  const name = parts
    .join(".")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return `${name} (.${ext})`;
};
