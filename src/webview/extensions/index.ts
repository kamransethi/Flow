/**
 * Barrel of all custom TipTap extension plugins.
 *
 * Each extension in this directory exports a `plugin: TipTapPlugin` descriptor.
 * editorExtensions.ts imports the positional segment exports and places each
 * segment at the correct slot relative to the third-party extensions, preserving
 * the original rawExtensions ordering from before Task 5.
 *
 * ORDER MATTERS within each segment — matches the original rawExtensions order
 * in buildEditorExtensions.
 */

import type { TipTapPlugin } from "../core/tipTapPlugin";
import { plugin as linkedContentExternalParserPlugin } from "./linkedContentExternalParser";
import { plugin as linkedContentNodePlugin } from "./LinkedContentNode";
import { plugin as mermaidPlugin } from "./mermaid";
import { plugin as ofkPlugin } from "./ofk";
import { plugin as cliDiagramPlugin } from "./cliDiagram";
import { plugin as panelsTableWrapperPlugin } from "./panelsTableWrapper";
import { plugin as tocBlockPlugin } from "./toc";
import { plugin as indentedImageCodeBlockPlugin } from "./indentedImageCodeBlock";
import { plugin as spaceFriendlyImagePathsPlugin } from "./spaceFriendlyImagePaths";
import { plugin as githubAlertsPlugin } from "./githubAlerts";
import { plugin as htmlPreservationPlugin } from "./htmlPreservation";
import { plugin as htmlCommentPlugin } from "./htmlComment";
import { plugin as obsidianCommentPlugin } from "./obsidianComment";
import { plugin as footnotePreservationPlugin } from "./footnotePreservation";
import { plugin as textColorPlugin } from "./textColor";
import { plugin as characterReferencePlugin } from "./characterReference";
import { plugin as codeBlockWithUiPlugin } from "./codeBlockShikiWithUi";
import { plugin as paragraphMarkdownFixPlugin } from "./paragraphMarkdownFix";
import { plugin as taskItemClipboardFixPlugin } from "./taskItemClipboardFix";
import { plugin as orderedListMarkdownFixPlugin } from "./orderedListMarkdownFix";
import { plugin as blankLinePlaceholderPlugin } from "./blankLinePlaceholder";
import { plugin as tabIndentationPlugin } from "./tabIndentation";
import { plugin as imageBoundaryNavPlugin } from "./imageBoundaryNav";
import { plugin as commandKeymapsPlugin } from "./commandKeymaps";
import { plugin as blockArrowNavPlugin } from "./blockArrowNav";
import { plugin as backspaceKeymapPlugin } from "./backspaceKeymap";
import { plugin as markdownInputRulesPlugin } from "./markdownInputRules";
import { plugin as undoGroupingPlugin } from "./undoGrouping";
import { plugin as customImagePlugin } from "./customImage";
import { plugin as imageUploadPlugin } from "./imageUploadPlugin";
import { plugin as findAndReplacePlugin } from "./findAndReplace";
import { plugin as commandRegistryPlugin } from "./CommandRegistry";
import { plugin as aiExplainPlugin } from "./aiExplainExtension";
import { plugin as blockHandlePlugin } from "./blockHandle";
import { plugin as spellCheckPlugin } from "./spellCheck";
import { plugin as linkGuardianMarksPlugin } from "./linkGuardianMarks";
import { plugin as wikilinkNodePlugin } from "./WikilinkNode";
import { plugin as markdownFileLinkNodePlugin } from "./MarkdownFileLinkNode";
import { plugin as wikilinkSuggestionPlugin } from "./WikilinkSuggestion";
import { plugin as hashtagDecorationPlugin } from "./HashtagDecoration";
import { plugin as blockGapIndicatorPlugin } from "./blockGapIndicator";
import { plugin as panelsCellDecorationsPlugin } from "./panelsCellDecorations";
import { plugin as panelsCommandsPlugin } from "./panelsCommands";
import { plugin as blockPropertiesCardPlugin } from "./blockPropertiesCard";
import { plugin as agentReviewPlugin } from "./agentReview";
import { plugin as headingFoldsPlugin } from "./headingFolds";
import { plugin as blockSelectionPlugin } from "./blockSelection";

/**
 * Slot 1: custom extensions placed before Highlight/Typography/Placeholder/CharacterCount.
 * These must intercept links, fenced blocks, images, and alerts before the core kit loads.
 */
export const EXTENSIONS_BEFORE_HIGHLIGHT: readonly TipTapPlugin[] = [
  // LinkedContentExternalParser must be first to intercept paragraph links before Paragraph node
  linkedContentExternalParserPlugin,
  // Also intercepts paragraph tokens (at a lower priority): keeps an image-only
  // paragraph wrapped, since our image node is inline rather than block
  paragraphMarkdownFixPlugin,
  // LinkedContentNode intercepts all registered format fenced blocks
  linkedContentNodePlugin,
  // Mermaid must be before CodeBlockWithUi to intercept mermaid code blocks
  mermaidPlugin,
  // Same: intercept ```ofk fences (with a view="…" info string)
  ofkPlugin,
  cliDiagramPlugin,
  // TocBlock must be before CodeBlockWithUi to intercept toc blocks
  tocBlockPlugin,
  // Must be before CodeBlockWithUi to intercept indented "code" tokens containing images
  indentedImageCodeBlockPlugin,
  // Fallback: treat standalone image lines with spaces in the path as images
  spaceFriendlyImagePathsPlugin,
  // GitHubAlerts must be before StarterKit to intercept alert blockquotes
  githubAlertsPlugin,
  // PanelsTableWrapper must be before StarterKit/Table to intercept the ::: panels fence
  panelsTableWrapperPlugin,
];

/**
 * Slot 2: HTML preservation extensions placed after CharacterCount, then the
 * "+" / grip margin handle (wraps @tiptap/extension-drag-handle).
 */
export const EXTENSIONS_BEFORE_DRAGHANDLE: readonly TipTapPlugin[] = [
  htmlPreservationPlugin,
  htmlCommentPlugin,
  obsidianCommentPlugin,
  footnotePreservationPlugin,
  blockHandlePlugin,
];

/**
 * Slot 3: Text color and character-reference marks, placed after the block
 * handle, before StarterKit.
 */
export const EXTENSIONS_BEFORE_STARTERKIT: readonly TipTapPlugin[] = [
  textColorPlugin,
  characterReferencePlugin,
];

/**
 * Slot 4: CodeBlock placed after StarterKit (which disables its own codeBlock),
 * before Markdown/TableKit/etc.
 */
export const EXTENSIONS_BEFORE_MARKDOWN: readonly TipTapPlugin[] = [
  codeBlockWithUiPlugin,
];

/**
 * Slot 5: List-fix and navigation extensions placed after TaskList, before Link.
 */
export const EXTENSIONS_BEFORE_LINK: readonly TipTapPlugin[] = [
  taskItemClipboardFixPlugin,
  orderedListMarkdownFixPlugin,
  blankLinePlaceholderPlugin,
  tabIndentationPlugin,
  imageBoundaryNavPlugin,
  commandKeymapsPlugin,
  blockArrowNavPlugin,
  backspaceKeymapPlugin,
  markdownInputRulesPlugin,
  undoGroupingPlugin,
];

/**
 * Slot 6: Image extensions placed after Link, before BubbleMenu.
 */
export const EXTENSIONS_BEFORE_BUBBLEMENU: readonly TipTapPlugin[] = [
  customImagePlugin,
  imageUploadPlugin,
];

/**
 * Slot 7: Utility extensions placed after TableOfContents, before Gapcursor.
 */
export const EXTENSIONS_BEFORE_GAPCURSOR: readonly TipTapPlugin[] = [
  findAndReplacePlugin,
  commandRegistryPlugin,
  aiExplainPlugin,
  spellCheckPlugin,
  linkGuardianMarksPlugin,
];

/**
 * Slot 8: Wikilink and decoration extensions placed after Gapcursor.
 */
export const EXTENSIONS_AFTER_GAPCURSOR: readonly TipTapPlugin[] = [
  wikilinkNodePlugin,
  markdownFileLinkNodePlugin,
  wikilinkSuggestionPlugin,
  hashtagDecorationPlugin,
  blockGapIndicatorPlugin,
  // Purely presentational decoration plugin (no schema, no markdown tokens) —
  // placed alongside hashtagDecorationPlugin, the other decoration-only extension.
  panelsCellDecorationsPlugin,
  // Command-only extension (addCommands() only, no schema/tokenizers) — no
  // load-order dependency, placed alongside its sibling panels extension.
  panelsCommandsPlugin,
  // Agent edit review (spec 142): decorations and review keys only, no schema.
  agentReviewPlugin,
  // Focus & blocks: collapsible sections and multi-block selection, no schema.
  headingFoldsPlugin,
  blockSelectionPlugin,
  // Floating card for the code block or callout under the cursor (plugin view
  // and key handling only, no schema). Last so its Escape handler runs before
  // block selection's.
  blockPropertiesCardPlugin,
];

/**
 * Convenience re-export of all extensions in their original interleaved order.
 * Kept for reference and any tooling that iterates all plugins without caring
 * about their third-party neighbours.
 */
export const ALL_EXTENSIONS: readonly TipTapPlugin[] = [
  ...EXTENSIONS_BEFORE_HIGHLIGHT,
  ...EXTENSIONS_BEFORE_DRAGHANDLE,
  ...EXTENSIONS_BEFORE_STARTERKIT,
  ...EXTENSIONS_BEFORE_MARKDOWN,
  ...EXTENSIONS_BEFORE_LINK,
  ...EXTENSIONS_BEFORE_BUBBLEMENU,
  ...EXTENSIONS_BEFORE_GAPCURSOR,
  ...EXTENSIONS_AFTER_GAPCURSOR,
];
