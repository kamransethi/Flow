/**
 * Pure model for the block menu (ADR 0013): which commands each surface lists,
 * how they are grouped, and which characters of a label a query matched.
 * `blockMenu.ts` and the slash menu render it; nothing here touches the DOM.
 */

import {
  COMMAND_GROUP_LABELS,
  EDITOR_COMMAND_IDS,
  listEditorCommands as listAllEditorCommands,
  type EditorCommandGroup,
  type EditorCommandId,
  type EditorCommandMeta,
  type ListEditorCommandsOptions,
} from "../../shared/editorCommandMeta";
import { isRequirementMet } from "./aiState";

/**
 * Same as `editorCommands.listEditorCommands`: hides commands whose AI
 * provider is off. Kept local because editorCommands imports the link dialog,
 * which imports this module.
 */
function listEditorCommands(
  options: ListEditorCommandsOptions,
): EditorCommandMeta[] {
  return listAllEditorCommands(options).filter((meta) =>
    isRequirementMet(meta.requires),
  );
}

const KNOWN_IDS: ReadonlySet<string> = new Set(EDITOR_COMMAND_IDS);

/** Narrows listing metadata, whose `id` is a plain string, to a typed id. */
export function toCommandId(id: string): EditorCommandId | null {
  return KNOWN_IDS.has(id) ? (id as EditorCommandId) : null;
}

/** Surfaces that show the insert catalogue. */
export type CatalogueSurface = "blockMenu" | "slash";

export interface CatalogueSection {
  /** Heading shown above the section; absent for ranked search results. */
  heading?: string;
  commands: EditorCommandMeta[];
}

/**
 * The catalogue for a surface. Without a query, commands are grouped under the
 * block-menu group headings in registry order. With a query the result is one
 * flat list ranked best match first, because a heading per group would
 * interleave with the ranking.
 */
export function buildCatalogue(
  surface: CatalogueSurface,
  query = "",
): CatalogueSection[] {
  const commands = listEditorCommands({ surface, query });
  if (commands.length === 0) {
    return [];
  }
  if (query.trim()) {
    return [{ commands }];
  }

  const sections: CatalogueSection[] = [];
  let lastGroup: EditorCommandGroup | undefined;
  for (const command of commands) {
    if (command.group !== lastGroup) {
      sections.push({
        heading: COMMAND_GROUP_LABELS[command.group],
        commands: [],
      });
      lastGroup = command.group;
    }
    sections[sections.length - 1].commands.push(command);
  }
  return sections;
}

export function flattenCatalogue(
  sections: readonly CatalogueSection[],
): EditorCommandMeta[] {
  return sections.flatMap((section) => section.commands);
}

export interface TextSegment {
  text: string;
  match: boolean;
}

/**
 * Positions of `token`'s letters in order within `lower`, starting at a word
 * start when one fits so "tbl" marks "table" rather than the t of "insert".
 */
function skippedLetterMatch(lower: string, token: string): number[] {
  const starts: number[] = [];
  for (let i = 0; i < lower.length; i += 1) {
    if (lower[i] === token[0]) starts.push(i);
  }
  const wordStarts = starts.filter(
    (i) => i === 0 || /[^a-z0-9]/.test(lower[i - 1]),
  );
  for (const start of [...wordStarts, ...starts]) {
    const letters = [start];
    let cursor = start + 1;
    for (const ch of token.slice(1)) {
      const next = lower.indexOf(ch, cursor);
      if (next < 0) break;
      letters.push(next);
      cursor = next + 1;
    }
    if (letters.length === token.length) return letters;
  }
  return [];
}

/**
 * Splits `text` so the parts a query matched can be emphasised. Each
 * whitespace-separated word marks its first occurrence; a word that is not a
 * substring marks its letters in order, mirroring the skipped-letter match
 * `listEditorCommands` accepts ("tbl" marks the t, b and l of "table").
 */
export function highlightSegments(text: string, query: string): TextSegment[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [{ text, match: false }];
  }

  const lower = text.toLowerCase();
  const marked = new Array<boolean>(text.length).fill(false);

  for (const token of tokens) {
    const at = lower.indexOf(token);
    if (at >= 0) {
      marked.fill(true, at, at + token.length);
      continue;
    }
    if (token.length < 2) {
      continue;
    }

    for (const index of skippedLetterMatch(lower, token)) {
      marked[index] = true;
    }
  }

  const segments: TextSegment[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const last = segments[segments.length - 1];
    if (last && last.match === marked[i]) {
      last.text += text[i];
    } else {
      segments.push({ text: text[i], match: marked[i] });
    }
  }
  return segments;
}

/** Turn-into groups, in the order the block handle lists them. */
const TURN_INTO_GROUPS: readonly EditorCommandGroup[] = [
  "text",
  "turnInto",
  "lists",
];

export interface BlockHandleCommands {
  /** Commands that change what the block is. Empty for non-text blocks. */
  turnInto: EditorCommandMeta[];
  /** Duplicate, Copy link, Ask AI. */
  actions: EditorCommandMeta[];
  /** Destructive commands; the menu shows them last. */
  danger: EditorCommandMeta[];
}

/** What the block handle offers for a block; `isTextBlock` gates Turn into. */
export function blockHandleCommands(isTextBlock: boolean): BlockHandleCommands {
  const all = listEditorCommands({
    surface: "blockHandle",
    context: isTextBlock ? "text" : undefined,
  });

  const turnInto = isTextBlock
    ? all
        .filter((meta) => TURN_INTO_GROUPS.includes(meta.group))
        .sort(
          (a, b) =>
            TURN_INTO_GROUPS.indexOf(a.group) -
            TURN_INTO_GROUPS.indexOf(b.group),
        )
    : [];

  const block = all.filter((meta) => meta.group === "block");
  return {
    turnInto,
    actions: block.filter((meta) => !meta.danger),
    danger: block.filter((meta) => meta.danger),
  };
}
