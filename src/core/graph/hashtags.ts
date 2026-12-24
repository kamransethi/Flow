/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Hashtag parsing aligned with Foam (packages/foam-core/src/utils/hashtags.ts).
 */

export const HASHTAG_REGEX =
  /(?<=^|\s)#([\p{L}\p{Extended_Pictographic}/_-](?:[\p{L}\p{Extended_Pictographic}\p{N}/_-]|\uFE0F|\p{Emoji_Modifier})*)/gmu;

export const WORD_REGEX =
  /(?<=^|\s)([0-9]*[\p{L}\p{Extended_Pictographic}/_-](?:[\p{L}\p{Extended_Pictographic}\p{N}/_-]|\uFE0F|\p{Emoji_Modifier})*)/gmu;

const HEX_COLOUR = /^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function extractHashtags(
  text: string,
): Array<{ label: string; offset: number }> {
  if (!text) {
    return [];
  }
  return Array.from(text.matchAll(HASHTAG_REGEX))
    .filter((m) => !HEX_COLOUR.test(m[1]))
    .map((m) => ({
      label: m[1],
      offset: m.index ?? 0,
    }));
}

export function extractTagsFromProp(prop: string | string[]): string[] {
  const text = Array.isArray(prop) ? prop.join(" ") : prop;
  if (!text) {
    return [];
  }
  return Array.from(text.matchAll(WORD_REGEX)).map((m) => m[1]);
}
