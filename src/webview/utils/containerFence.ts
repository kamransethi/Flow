/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

export interface ContainerFenceMatch {
  raw: string;
  attrLine: string;
  inner: string;
}

const OPEN_RE = /^::: ?(\S+)(.*)$/;
const CLOSE_RE = /^:::\s*$/;

/**
 * Matches a `::: typeName ...` fence at the start of `src` through its
 * balanced closing `:::`, counting any nested `::: word` / bare `:::`
 * lines to find the correct close even when panels/rows/grids nest.
 * Returns null if `src` doesn't open with this exact type, or the fence
 * is never closed (caller should let normal markdown handle the text).
 */
export function matchContainerFence(
  src: string,
  typeName: string,
): ContainerFenceMatch | null {
  const lines = src.split("\n");
  const openMatch = (lines[0] ?? "").match(OPEN_RE);
  if (!openMatch || openMatch[1] !== typeName) {
    return null;
  }

  let depth = 1;
  let endLineIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (OPEN_RE.test(line)) {
      depth += 1;
    } else if (CLOSE_RE.test(line)) {
      depth -= 1;
      if (depth === 0) {
        endLineIndex = i;
        break;
      }
    }
  }
  if (endLineIndex === -1) {
    return null;
  }

  return {
    raw: lines.slice(0, endLineIndex + 1).join("\n") + "\n",
    attrLine: openMatch[2].trim(),
    inner: lines.slice(1, endLineIndex).join("\n"),
  };
}
