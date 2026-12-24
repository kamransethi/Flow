/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { DialogSystem } from "../../core/dialogSystem";

/**
 * Huge Image Dialog
 *
 * Shows a dialog when user drops/pastes a very large image (>2000px or >2MB),
 * offering to resize it to a suggested resolution before inserting.
 */

export interface HugeImageOptions {
  action: "resize-suggested" | "resize-custom" | "use-original";
  customWidth?: number;
  customHeight?: number;
}

/**
 * Check if image is huge (exceeds thresholds)
 */
export function isHugeImage(file: File): boolean {
  // File size threshold: > 2MB
  if (file.size > 2 * 1024 * 1024) {
    return true;
  }

  // Pixel threshold will be checked after image loads
  // For now, we'll check file size only
  return false;
}

/**
 * Get image dimensions from File
 * Returns null if dimensions can't be determined
 */
function getImageDimensions(
  file: File,
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.width, height: img.height });
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };

    img.src = url;
  });
}

/**
 * Calculate suggested resolution based on editor width
 * Uses 80% of editor content width (max-width: 1400px from CSS)
 */
function calculateSuggestedResolution(
  originalWidth: number,
  originalHeight: number,
): { width: number; height: number } {
  // Editor max-width is 1400px, use 80% = 1120px
  const maxEditorWidth = 1400;
  const suggestedWidth = Math.min(
    Math.round(maxEditorWidth * 0.8),
    originalWidth,
  );
  const aspectRatio = originalWidth / originalHeight;
  const suggestedHeight = Math.round(suggestedWidth / aspectRatio);

  return { width: suggestedWidth, height: suggestedHeight };
}

/**
 * Format file size for display
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Show huge image dialog
 * Returns null if user cancels, otherwise returns resize options
 */
export async function showHugeImageDialog(
  file: File,
  _cursorPosition?: { x: number; y: number },
): Promise<HugeImageOptions | null> {
  // Check file size first (quick check)
  const isHuge = isHugeImage(file);
  if (!isHuge) {
    return null; // Not huge, no dialog needed
  }

  // Get image dimensions
  const dimensions = await getImageDimensions(file);
  if (!dimensions) {
    // Can't determine dimensions, proceed with original
    return null;
  }

  // Check pixel threshold: > 2000px width OR > 2000px height
  const pixelThreshold = 2000;
  if (
    dimensions.width <= pixelThreshold &&
    dimensions.height <= pixelThreshold
  ) {
    return null; // Not huge by pixel count
  }

  // Calculate suggested resolution
  const suggested = calculateSuggestedResolution(
    dimensions.width,
    dimensions.height,
  );

  const thumbnailUrl = URL.createObjectURL(file);

  const content = document.createElement("div");
  const thumbnail = document.createElement("img");
  thumbnail.src = thumbnailUrl;
  thumbnail.alt = "";
  thumbnail.className = "dialog-thumbnail";
  content.appendChild(thumbnail);
  for (const line of [
    "This image is very large:",
    `${dimensions.width} × ${dimensions.height}px (${formatFileSize(file.size)})`,
    `Suggested size: ${suggested.width} × ${suggested.height}px`,
  ]) {
    const p = document.createElement("p");
    p.className = "ui-dialog-message";
    p.textContent = line;
    content.appendChild(p);
  }

  let choice: HugeImageOptions | null = null;
  const handle = DialogSystem.openForm({
    title: "Resize large image",
    size: "sm",
    body: content,
    primary: "Resize to suggested",
    secondary: {
      label: "Use original",
      onClick: (ctx) => {
        choice = { action: "use-original" };
        ctx.close(ctx.values);
      },
    },
    onSubmit: () => {
      choice = {
        action: "resize-suggested",
        customWidth: suggested.width,
        customHeight: suggested.height,
      };
    },
  });

  try {
    const result = await handle.result;
    return result ? choice : null;
  } finally {
    URL.revokeObjectURL(thumbnailUrl);
  }
}
