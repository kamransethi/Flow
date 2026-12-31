/**
 * Cached-preview comment codec for BPMN/DMN fences. SVG is base64-encoded so
 * it never contains `-->` which would break the comment. Pure; usable from
 * the host and the webview.
 */

const PREVIEW_COMMENT_RE = /\n<!-- flow-preview: ([A-Za-z0-9+/=]+) -->$/;

export function stripFlowPreview(content: string): string {
  return content.replace(PREVIEW_COMMENT_RE, "").trimEnd();
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function extractFlowPreview(content: string): string | null {
  const m = content.match(PREVIEW_COMMENT_RE);
  if (!m) return null;
  try {
    return fromBase64Utf8(m[1]);
  } catch {
    return null;
  }
}

export function appendFlowPreview(xml: string, svg: string): string {
  const b64 = toBase64Utf8(svg);
  return `${stripFlowPreview(xml)}\n<!-- flow-preview: ${b64} -->`;
}
