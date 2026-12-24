/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Gives generated Excalidraw element skeletons the editor's professional look:
 * no sloppiness (roughness 0) and one clean font. Applied before
 * `convertToExcalidrawElements`, so text is measured in the final font.
 * Drawings the user draws by hand get the same look from the panel's
 * `currentItem*` defaults.
 */

type Skeleton = Record<string, unknown>;

export function applyProfessionalStyle<T extends Skeleton>(
  skeletons: readonly T[],
  fontFamily: number,
): T[] {
  return skeletons.map((el) => {
    const styled: Skeleton = { ...el, roughness: 0 };
    if (el.type === "text") styled.fontFamily = fontFamily;
    const label = el.label;
    if (label && typeof label === "object") {
      styled.label = { ...(label as Skeleton), fontFamily };
    }
    return styled as T;
  });
}
