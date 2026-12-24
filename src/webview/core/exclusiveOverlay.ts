/**
 * One click-opened floating layer at a time: opening a menu, popover or picker
 * closes the previous one, and re-clicking its trigger toggles it off.
 */
export type ExclusiveAnchor = Element | { x: number; y: number } | null;

export interface ExclusiveLayer {
  anchor: ExclusiveAnchor;
  close: () => void;
  el?: HTMLElement;
}

let active: ExclusiveLayer | null = null;

function sameAnchor(a: ExclusiveAnchor, b: ExclusiveAnchor): boolean {
  if (!a || !b) return false;
  if (a instanceof Element || b instanceof Element) return a === b;
  return a.x === b.x && a.y === b.y;
}

export function closeExclusiveFor(
  anchor: ExclusiveAnchor,
): ExclusiveLayer | null {
  if (!active || !sameAnchor(active.anchor, anchor)) return null;
  const layer = active;
  active = null;
  layer.close();
  return layer;
}

export function closeActiveExclusive(): void {
  const layer = active;
  if (!layer) return;
  active = null;
  layer.close();
}

/** Make `layer` the one open floating layer, closing any previous one. */
export function activateExclusive(layer: ExclusiveLayer): () => void {
  const previous = active;
  active = null;
  if (previous && previous.close !== layer.close) previous.close();
  active = layer;
  return () => {
    if (active === layer) active = null;
  };
}
