// Bridge for TipTap editorProps callbacks that must be wired at editor-creation time
// but implemented by the imageDragDrop feature (which runs after editor creation).
// The feature registers its handlers here; editor.ts calls through these functions.

type DropHandler = (
  view: unknown,
  event: Event,
  slice: unknown,
  moved: boolean,
) => boolean;
type PasteHandler = (view: unknown, event: Event, slice: unknown) => boolean;

let _drop: DropHandler | null = null;
let _paste: PasteHandler | null = null;

export function registerImageDropHandler(h: DropHandler): void {
  _drop = h;
}
export function registerImagePasteHandler(h: PasteHandler): void {
  _paste = h;
}

export function callImageDropHandler(
  view: unknown,
  event: Event,
  slice: unknown,
  moved: boolean,
): boolean {
  return _drop?.(view, event, slice, moved) ?? false;
}
export function callImagePasteHandler(
  view: unknown,
  event: Event,
  slice: unknown,
): boolean {
  return _paste?.(view, event, slice) ?? false;
}
