/**
 * Tracks which image uploads are in flight so editorSync can defer
 * document saves until all uploads complete, preventing race conditions.
 *
 * Extracted from features/image/dragDrop.ts so editorSync.ts can import
 * from utils/ instead of features/ (eliminates a Core→Features violation).
 */

const pendingImageSaves = new Set<string>();

export function addPendingImageSave(placeholderId: string): void {
  pendingImageSaves.add(placeholderId);
}

export function removePendingImageSave(placeholderId: string): void {
  pendingImageSaves.delete(placeholderId);
}

export function hasPendingImageSaves(): boolean {
  return pendingImageSaves.size > 0;
}

export function getPendingImageCount(): number {
  return pendingImageSaves.size;
}
