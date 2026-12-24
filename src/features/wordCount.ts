/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

import * as vscode from "vscode";
import { updateFlowStatus, type NoteStats } from "../services/flowStatusState";
import { getActiveDocumentUri } from "./agentMarkdown/skillStatusBar";
import { stripObsidianComments } from "../shared/reviewComments";

/**
 * Document statistics interface
 */
export interface DocumentStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  lines: number;
  paragraphs: number;
  readingTime: number;
}

/**
 * Calculate document statistics from text content
 *
 * This is a pure function that can be easily unit tested.
 * It handles edge cases like empty documents and markdown syntax.
 */
export function calculateStats(text: string): DocumentStats {
  // Review comments are annotations, not document content.
  text = stripObsidianComments(text);
  // Handle empty or whitespace-only text
  if (!text || !text.trim()) {
    return {
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      lines: text ? text.split("\n").length : 0,
      paragraphs: 0,
      readingTime: 0,
    };
  }

  // Word count: split on whitespace, filter empty strings
  // This handles multiple spaces, tabs, newlines correctly
  const words = text.split(/\s+/).filter((w) => w.length > 0).length;

  // Character counts
  const characters = text.length;
  const charactersNoSpaces = text.replace(/\s/g, "").length;

  // Line count (empty document has 1 line)
  const lines = text.split("\n").length;

  // Paragraph count: blocks separated by 2+ newlines
  const paragraphs = text.split(/\n\n+/).filter((p) => p.trim()).length;

  // Reading time: average 200 WPM, minimum 1 minute for non-empty docs
  const readingTime = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;

  return {
    words,
    characters,
    charactersNoSpaces,
    lines,
    paragraphs,
    readingTime,
  };
}

/**
 * Format stats into a tooltip string
 */
export function formatStatsTooltip(stats: DocumentStats): string {
  return [
    `${stats.characters.toLocaleString()} characters`,
    `${stats.charactersNoSpaces.toLocaleString()} characters (no spaces)`,
    `${stats.lines.toLocaleString()} lines`,
    `${stats.paragraphs.toLocaleString()} paragraphs`,
    `~${stats.readingTime} min read`,
  ].join("\n");
}

/**
 * Check if a document is a markdown file
 */
export function isMarkdownDocument(document: vscode.TextDocument): boolean {
  return document.languageId === "markdown";
}

/**
 * The active Markdown note: the active tab's document (the Flow custom editor
 * has no `activeTextEditor`), else the active text editor's document.
 */
export function getActiveMarkdownDocument(): vscode.TextDocument | undefined {
  const uri = getActiveDocumentUri();
  if (!uri) return undefined;
  const key = uri.toString();
  const editorDoc = vscode.window.activeTextEditor?.document;
  const document =
    editorDoc && editorDoc.uri.toString() === key
      ? editorDoc
      : vscode.workspace.textDocuments.find((d) => d.uri.toString() === key);
  return document && isMarkdownDocument(document) ? document : undefined;
}

function fileNameOf(document: vscode.TextDocument): string {
  const segments = document.uri.path.split("/");
  return segments[segments.length - 1] || document.fileName;
}

/**
 * Pure: the Writing slice's note stats for a document's text and the
 * current selection's text (undefined when nothing is selected).
 */
export function computeNoteStats(
  fileName: string,
  text: string,
  selectedText?: string,
): NoteStats {
  const stats = calculateStats(text);
  return {
    fileName,
    words: stats.words,
    characters: stats.characters,
    readingTime: stats.readingTime,
    selectedWords:
      selectedText !== undefined
        ? calculateStats(selectedText).words
        : undefined,
  };
}

/**
 * Word Count Feature
 *
 * Publishes the active Markdown note's stats (and selection word count) to
 * the shared Writing state, rendered by the Writing status bar item
 * (`flow.status.writing`) and the Writing view (spec 125). Registers
 * `flow.showDetailedStats`, the Writing item's click.
 */
export class WordCountFeature {
  private disposables: vscode.Disposable[] = [];

  /**
   * Activate the word count feature
   */
  activate(context: vscode.ExtensionContext): void {
    const update = () => this.update();
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument(update),
      vscode.window.onDidChangeActiveTextEditor(update),
      vscode.window.onDidChangeTextEditorSelection(update),
      vscode.window.tabGroups.onDidChangeTabs(update),
    );

    // Add to subscriptions for cleanup
    context.subscriptions.push(...this.disposables);

    // The Writing status bar item's click target
    context.subscriptions.push(
      vscode.commands.registerCommand("flow.showDetailedStats", () => {
        this.showDetailedStats();
      }),
    );

    // Initial update
    this.update();
  }

  /** Publish the active note's stats, or clear them when none is active. */
  update(): void {
    const document = getActiveMarkdownDocument();
    if (!document) {
      updateFlowStatus("writing", { note: undefined });
      return;
    }
    const editor = vscode.window.activeTextEditor;
    const selection =
      editor &&
      editor.document.uri.toString() === document.uri.toString() &&
      !editor.selection.isEmpty
        ? editor.document.getText(editor.selection)
        : undefined;
    updateFlowStatus("writing", {
      note: computeNoteStats(
        fileNameOf(document),
        document.getText(),
        selection,
      ),
    });
  }

  /**
   * Show detailed stats as a transient status bar message
   */
  showDetailedStats(): void {
    const document = getActiveMarkdownDocument();
    if (!document) {
      vscode.window.showWarningMessage("No markdown document open");
      return;
    }

    const stats = calculateStats(document.getText());

    const message = [
      `📊 Document Statistics`,
      `Words: ${stats.words.toLocaleString()}`,
      `Characters: ${stats.characters.toLocaleString()}`,
      `Lines: ${stats.lines.toLocaleString()}`,
      `Paragraphs: ${stats.paragraphs.toLocaleString()}`,
      `Reading time: ~${stats.readingTime} min`,
    ].join(" | ");

    vscode.window.setStatusBarMessage(message, 4000);
  }

  /**
   * Dispose of resources
   */
  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
  }
}
