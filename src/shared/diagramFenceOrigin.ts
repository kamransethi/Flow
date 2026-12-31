/** Where an inline diagram editor was opened from: a fence in the note. */
export interface DiagramFenceOrigin {
  /** 1-based index among same-format fences when the editor opened. */
  index: number;
  /** Fence body as it was when the editor opened. */
  body: string;
}
