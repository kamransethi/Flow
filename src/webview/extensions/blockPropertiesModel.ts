/**
 * Pure rules behind the block properties card (`blockPropertiesCard.ts`):
 * which block the card is for, when it shows, and the document edits its
 * controls make. Only callouts get the floating card; a code block's controls
 * are its own toolbar (`codeBlockShikiWithUi.ts`), but the `block.properties`
 * command still finds the code block through `findBlockPropertiesTarget`.
 * Kept free of DOM so it is tested against plain ProseMirror states.
 *
 * The edits only touch attributes the Markdown serializers already write:
 * a code block's `language` (the fence info string) and a callout's
 * `alertType` (`> [!TYPE]`). Nothing new reaches the file. Unwrapping a
 * callout or code block is shared with the editor commands in
 * `core/blockUnwrap.ts`.
 */

import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  NodeSelection,
  type Selection,
  type Transaction,
} from "@tiptap/pm/state";

/**
 * Dispatched (bubbling) by the callout node view when its "More" chip is
 * pressed. The card listens on the editor DOM, so node views never import it.
 */
export const OPEN_BLOCK_PROPERTIES_EVENT = "flow:open-block-properties";

export interface OpenBlockPropertiesDetail {
  /** Position before the block. */
  pos: number;
}

export type BlockPropertiesKind = "codeBlock" | "callout";

export interface BlockPropertiesTarget {
  kind: BlockPropertiesKind;
  /** Position before the block. */
  pos: number;
  node: ProseMirrorNode;
}

/** The kind of properties a node has, or null when it has none. */
export function blockPropertiesKind(
  node: ProseMirrorNode,
): BlockPropertiesKind | null {
  if (node.type.name === "codeBlock") return "codeBlock";
  if (node.type.name === "githubAlert" && node.attrs.alertType) {
    return "callout";
  }
  return null;
}

/**
 * The code block or callout holding the whole selection: a node selection of
 * one, or the innermost one around both ends (a code block inside a callout
 * wins over the callout).
 */
export function findBlockPropertiesTarget(
  selection: Selection,
): BlockPropertiesTarget | null {
  if (selection instanceof NodeSelection) {
    const kind = blockPropertiesKind(selection.node);
    if (kind) return { kind, pos: selection.from, node: selection.node };
  }
  const { $from, to } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    const kind = blockPropertiesKind(node);
    if (!kind) continue;
    const pos = $from.before(depth);
    if (to > pos + node.nodeSize) return null;
    return { kind, pos, node };
  }
  return null;
}

/**
 * The block that gets the floating card: the innermost code block or callout
 * holding the selection, when that is a callout. A code block inside a callout
 * returns null, so the cursor there shows the code block's toolbar only.
 */
export function findCardTarget(
  selection: Selection,
): BlockPropertiesTarget | null {
  const target = findBlockPropertiesTarget(selection);
  return target?.kind === "callout" ? target : null;
}

/**
 * True when the selection bar would show (a non-empty range or cell
 * selection). The card stays out of its way.
 */
export function selectionBarCovers(selection: Selection): boolean {
  return !selection.empty && !(selection instanceof NodeSelection);
}

/** Transaction meta the card reads (plugin key `blockPropertiesCard`). */
export type BlockPropertiesMeta =
  | { action: "open" }
  | { action: "close" }
  /** A card control changed the block: keep the card up. */
  | { action: "keep" };

export interface BlockPropertiesCardState {
  /** The block the card is for, or null. */
  targetPos: number | null;
  /** Hidden because the user is typing; cleared when the cursor moves. */
  suppressed: boolean;
  /** Closed with Escape; cleared when the cursor leaves the block or it is reopened. */
  dismissed: boolean;
}

export const INITIAL_CARD_STATE: BlockPropertiesCardState = {
  targetPos: null,
  suppressed: false,
  dismissed: false,
};

export interface CardTransition {
  docChanged: boolean;
  selectionSet: boolean;
  meta: BlockPropertiesMeta | undefined;
  targetPos: number | null;
}

/** Next card state for one transaction. */
export function nextCardState(
  prev: BlockPropertiesCardState,
  t: CardTransition,
): BlockPropertiesCardState {
  const { targetPos } = t;
  if (t.meta?.action === "open") {
    return { targetPos, suppressed: false, dismissed: false };
  }
  if (t.meta?.action === "close") {
    return { targetPos, suppressed: prev.suppressed, dismissed: true };
  }
  const sameTarget = targetPos !== null && targetPos === prev.targetPos;
  if (t.docChanged && t.meta?.action !== "keep") {
    // Typing (or any edit that is not a card control) hides the card.
    return {
      targetPos,
      suppressed: true,
      dismissed: sameTarget && prev.dismissed,
    };
  }
  if (!sameTarget) {
    return { targetPos, suppressed: false, dismissed: false };
  }
  if (t.selectionSet && !t.docChanged) {
    // The cursor moved inside the same block: show again after typing.
    return { targetPos, suppressed: false, dismissed: prev.dismissed };
  }
  return { ...prev, targetPos };
}

/** Whether the card should be on screen. */
export function isCardVisible(
  state: BlockPropertiesCardState,
  selection: Selection,
  opts: { editable: boolean; focused: boolean },
): boolean {
  return (
    state.targetPos !== null &&
    !state.suppressed &&
    !state.dismissed &&
    opts.editable &&
    opts.focused &&
    !selectionBarCovers(selection)
  );
}

// ── Edits ───────────────────────────────────────────────────────────────

function nodeAt(tr: Transaction, pos: number, type: string) {
  const node = tr.doc.nodeAt(pos);
  return node && node.type.name === type ? node : null;
}

/**
 * Set a code block's language (its fence info string). Empty or blank text
 * clears it, which serializes as a bare fence, exactly like the old inline
 * picker's "None".
 */
export function setCodeBlockLanguage(
  tr: Transaction,
  pos: number,
  language: string | null,
): boolean {
  const node = nodeAt(tr, pos, "codeBlock");
  if (!node) return false;
  const next = language?.trim() || null;
  if ((node.attrs.language ?? null) === next) return false;
  tr.setNodeMarkup(pos, undefined, { ...node.attrs, language: next });
  return true;
}

export type CalloutType = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

/** Card labels for the callout types, in GitHub's order. */
export const CALLOUT_TYPE_OPTIONS: ReadonlyArray<{
  value: CalloutType;
  label: string;
}> = [
  { value: "NOTE", label: "Note" },
  { value: "TIP", label: "Tip" },
  { value: "IMPORTANT", label: "Important" },
  { value: "WARNING", label: "Warning" },
  { value: "CAUTION", label: "Caution" },
];

/** Set a callout's type (`> [!TYPE]`). */
export function setCalloutType(
  tr: Transaction,
  pos: number,
  type: CalloutType,
): boolean {
  const node = nodeAt(tr, pos, "githubAlert");
  if (!node || !CALLOUT_TYPE_OPTIONS.some((o) => o.value === type)) {
    return false;
  }
  if (node.attrs.alertType === type) return false;
  tr.setNodeMarkup(pos, undefined, { ...node.attrs, alertType: type });
  return true;
}
