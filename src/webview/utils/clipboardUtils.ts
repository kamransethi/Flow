/**
 * Author: Flux Software
 *
 * Clipboard utility wrapper providing cross-browser compatibility
 * with fallback for older browsers.
 */

/**
 * Copy text to clipboard using modern Clipboard API with fallback
 * @returns true if copy was successful, false otherwise
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  // Try modern Clipboard API first
  if (
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      console.warn(
        "[Flow] Clipboard API failed, falling back to execCommand",
        error,
      );
      // Fall through to execCommand fallback
    }
  }

  // Fallback to document.execCommand for older browsers
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);

    textArea.focus();
    textArea.select();

    const success = document.execCommand("copy");
    document.body.removeChild(textArea);

    return success;
  } catch (error) {
    console.error("[Flow] Clipboard fallback failed", error);
    return false;
  }
}
