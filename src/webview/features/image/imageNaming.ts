/**
 * Pure image-filename rules shared by drag/drop, paste and the naming
 * dialogs. Kept free of DOM/editor imports so confirmation.ts can use them
 * without importing dragDrop.ts (which imports confirmation.ts — that
 * closed an import cycle).
 */

/**
 * Image source type for naming context
 */
export type ImageSourceType = "dropped" | "pasted";

/**
 * Image dimensions
 */
export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Parsed image filename components
 */
export interface ParsedImageFilename {
  source: ImageSourceType | null;
  name: string;
  dimensions: ImageDimensions | null;
  extension: string;
}

/**
 * Strip a filename to a filesystem-safe stem: replace disallowed characters
 * with hyphens, collapse/trim hyphens, and cap length. This is the same rule
 * `generateImageName` applies to source filenames, reused for user-typed
 * names so there is one definition of "safe" across the feature.
 */
export function sanitizeImageFilenameStem(input: string): string {
  return (input || "")
    .trim()
    .replace(/[^a-zA-Z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
}

/**
 * Parse an image filename to extract components
 * Pattern: {source}_{name}_{width}x{height}px.{ext}
 * Also handles old format with timestamps for backward compatibility
 */
export function parseImageFilename(filename: string): ParsedImageFilename {
  // Check old pattern WITH timestamp FIRST (more specific)
  // Pattern: (dropped_|pasted_)?(.+?)_(\d{13})_(\d+)x(\d+)px\.(\w+)$
  const oldTimestampPattern =
    /^(dropped_|pasted_)?(.+?)_\d{13}_(\d+)x(\d+)px\.(\w+)$/;
  const oldTimestampMatch = filename.match(oldTimestampPattern);

  if (oldTimestampMatch) {
    const [, sourcePrefix, name, width, height, extension] = oldTimestampMatch;
    return {
      source: sourcePrefix
        ? (sourcePrefix.replace("_", "") as ImageSourceType)
        : null,
      name,
      dimensions: { width: parseInt(width, 10), height: parseInt(height, 10) },
      extension,
    };
  }

  // New pattern (no timestamp): (dropped_|pasted_)?(.+?)_(\d+)x(\d+)px\.(\w+)$
  const newPattern = /^(dropped_|pasted_)?(.+?)_(\d+)x(\d+)px\.(\w+)$/;
  const newMatch = filename.match(newPattern);

  if (newMatch) {
    const [, sourcePrefix, name, width, height, extension] = newMatch;
    return {
      source: sourcePrefix
        ? (sourcePrefix.replace("_", "") as ImageSourceType)
        : null,
      name,
      dimensions: { width: parseInt(width, 10), height: parseInt(height, 10) },
      extension,
    };
  }

  // Legacy format: {name}-{timestamp}.{ext}
  const legacyPattern = /^(.+?)-\d{13}\.(\w+)$/;
  const legacyMatch = filename.match(legacyPattern);

  if (legacyMatch) {
    const [, name, extension] = legacyMatch;
    return {
      source: null,
      name,
      dimensions: null,
      extension,
    };
  }

  // Can't parse - return basic info
  const ext = filename.split(".").pop()?.toLowerCase() || "png";
  const nameWithoutExt = filename.replace(/\.[^.]+$/, "");
  return {
    source: null,
    name: nameWithoutExt,
    dimensions: null,
    extension: ext,
  };
}

/**
 * Generate a safe image filename for saving into the workspace.
 *
 * Rules:
 * - Keep primary filenames clean (no dimensions).
 * - Only add `dropped_` / `pasted_` when the original name is missing or generic.
 * - Generic names use a timestamp (UTC, up to seconds) to reduce collisions.
 *
 * @param originalName - Original filename
 * @param source - How the image was added ('dropped' or 'pasted')
 * @param dimensions - Image dimensions (width x height)
 */
export function generateImageName(
  originalName: string,
  source: ImageSourceType,
  _dimensions: ImageDimensions,
): string {
  const trimmedName = (originalName || "").trim();
  const dotIndex = trimmedName.lastIndexOf(".");
  const hasExtension = dotIndex > 0 && dotIndex < trimmedName.length - 1;

  const isExtensionOnly =
    dotIndex === 0 &&
    trimmedName.length > 1 &&
    /^[.][a-zA-Z0-9]+$/.test(trimmedName);

  const rawStem = isExtensionOnly
    ? ""
    : hasExtension
      ? trimmedName.slice(0, dotIndex)
      : trimmedName;
  const rawExt = isExtensionOnly
    ? trimmedName.slice(1)
    : hasExtension
      ? trimmedName.slice(dotIndex + 1)
      : "";
  const extension = rawExt ? rawExt.toLowerCase() : "png";

  const stem = sanitizeImageFilenameStem(rawStem);

  const safeStem = stem || "image";

  const genericImageStems = new Set([
    "image",
    "screenshot",
    "clipboard-image",
    "clipboard_image",
  ]);
  const isGeneric = genericImageStems.has(safeStem.toLowerCase());

  const timestamp = (() => {
    const iso = new Date().toISOString(); // e.g. 2025-12-15T12:34:56.000Z
    const yyyymmdd = iso.slice(0, 10).replace(/-/g, "");
    const hhmmss = iso.slice(11, 19).replace(/:/g, "");
    return `${yyyymmdd}-${hhmmss}`;
  })();

  if (isGeneric) {
    return `${source}_${timestamp}.${extension}`;
  }

  return `${safeStem}.${extension}`;
}
