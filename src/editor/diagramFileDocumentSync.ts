/**
 * Host side of the shared text-diagram workbench for linked text files
 * (`.mmd`/`.d2`/`.dot`/`.gv`/`.ofk`, spec 276): the TextDocument stays the
 * source of truth for VS Code's close prompt and undo, while the explicit Save
 * checks the file's revision before writing and reports saved/conflict back to
 * the workbench. External changes are pushed into the workbench in place.
 */
import * as crypto from "crypto";
import * as vscode from "vscode";
import { logWarn } from "../core/logger";
import { MessageType } from "../shared/messageTypes";
import type { TextDiagramSavedPayload } from "../shared/payloads/textDiagramPayloads";
import { attachFlowPanel, type FlowPanelMessage } from "./flowPanel";

export interface DiagramFileDocumentSyncOptions {
  panel: vscode.WebviewPanel;
  document: vscode.TextDocument;
  /** Legacy webview→host message type carrying an edited source text. */
  changedType?: string;
  /** Push a legacy document update (kept for the old unit tests/harness). */
  postUpdate?: (text: string) => void;
  /** Push the generic workbench document update. */
  postDocumentUpdate?: (text: string, revision?: string) => void;
  /** Report an explicit Save result back to the workbench. */
  postSaved?: (result: TextDiagramSavedPayload) => void;
  /** Handle any other host message (render requests, docs, etc.). */
  onMessage: (message: FlowPanelMessage) => void | Promise<void>;
  logScope: string;
}

export function revisionOfText(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

async function readDiskText(document: vscode.TextDocument): Promise<string> {
  const bytes = await vscode.workspace.fs.readFile(document.uri);
  return new TextDecoder("utf-8").decode(bytes);
}

function replaceDocumentText(
  document: vscode.TextDocument,
  text: string,
): Thenable<boolean> {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    document.uri,
    new vscode.Range(0, 0, document.lineCount, 0),
    text,
  );
  return vscode.workspace.applyEdit(edit);
}

async function saveDocumentText(
  document: vscode.TextDocument,
  text: string,
): Promise<void> {
  if (document.getText() !== text) {
    const applied = await replaceDocumentText(document, text);
    if (!applied) throw new Error("The editor rejected the change.");
  }
  const save = document.save;
  if (typeof save === "function") {
    await save.call(document);
    return;
  }
  // Test doubles without a save() still exercise the write path.
  await vscode.workspace.fs.writeFile(
    document.uri,
    new TextEncoder().encode(text),
  );
}

export function attachDiagramFileDocumentSync(
  options: DiagramFileDocumentSyncOptions,
): void {
  const { panel, document } = options;
  let lastApplied: string | null = null;
  let revision = revisionOfText(document.getText());

  const docChange = vscode.workspace.onDidChangeTextDocument((e) => {
    if (e.document.uri.toString() !== document.uri.toString()) return;
    if (e.contentChanges.length === 0) return; // dirty-flag only
    const text = e.document.getText();
    if (text === lastApplied) return;
    lastApplied = null;
    if (options.postUpdate) options.postUpdate(text);
    options.postDocumentUpdate?.(text);
  });

  attachFlowPanel(panel, {
    document,
    onMessage: async (message) => {
      if (!message || typeof message.type !== "string") return;
      if (
        message.type === MessageType.TEXT_DIAGRAM_CHANGED ||
        (options.changedType && message.type === options.changedType)
      ) {
        if (
          typeof message.text !== "string" ||
          message.text === document.getText()
        )
          return;
        lastApplied = message.text;
        const ok = await replaceDocumentText(document, message.text);
        if (!ok) {
          lastApplied = null;
          logWarn(
            options.logScope,
            `Could not apply a change to ${document.uri.fsPath}`,
          );
        }
        return;
      }
      if (message.type === MessageType.TEXT_DIAGRAM_SAVE) {
        await handleSave(message);
        return;
      }
      if (message.type === MessageType.TEXT_DIAGRAM_OPEN_SOURCE) {
        await openDocumentBeside(document);
        return;
      }
      if (message.type === MessageType.TEXT_DIAGRAM_RELOAD) {
        await handleReload();
        return;
      }
      await options.onMessage(message);
    },
  });

  async function handleSave(message: FlowPanelMessage): Promise<void> {
    const text = typeof message.text === "string" ? message.text : null;
    if (text === null) return;
    const expected =
      typeof message.expectedRevision === "string"
        ? message.expectedRevision
        : revision;
    let diskText: string;
    try {
      diskText = await readDiskText(document);
    } catch (error) {
      void error;
      postSaved({
        ok: false,
        error: "The file could not be read. Nothing was saved.",
      });
      return;
    }
    if (revisionOfText(diskText) !== expected) {
      postSaved({
        ok: false,
        conflict: true,
        error:
          "The file changed on disk since it was opened. Nothing was saved; copy your changes and reopen it.",
      });
      return;
    }
    try {
      lastApplied = text;
      await saveDocumentText(document, text);
      const saved = document.getText();
      revision = revisionOfText(saved);
      postSaved({
        ok: true,
        revision,
        savedText: saved,
      });
    } catch (error) {
      lastApplied = null;
      postSaved({
        ok: false,
        error: `The file could not be saved: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }

  async function handleReload(): Promise<void> {
    let diskText: string;
    try {
      diskText = await readDiskText(document);
      if (document.getText() !== diskText) {
        lastApplied = diskText;
        const applied = await replaceDocumentText(document, diskText);
        if (!applied) {
          lastApplied = null;
          postSaved({
            ok: false,
            error: "The editor rejected the reloaded file.",
          });
          return;
        }
      }
      revision = revisionOfText(diskText);
      options.postUpdate?.(diskText);
      options.postDocumentUpdate?.(diskText, revision);
    } catch (error) {
      lastApplied = null;
      postSaved({
        ok: false,
        error: `The file could not be reloaded: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }

  function postSaved(result: TextDiagramSavedPayload): void {
    if (options.postSaved) options.postSaved(result);
  }

  panel.onDidDispose(() => {
    docChange.dispose();
  });
}

export async function openDocumentBeside(
  document: vscode.TextDocument,
): Promise<void> {
  const position = new vscode.Position(0, 0);
  await vscode.commands.executeCommand(
    "vscode.openWith",
    document.uri,
    "default",
    {
      viewColumn: vscode.ViewColumn.Beside,
      selection: new vscode.Range(position, position),
      preview: false,
    },
  );
}
