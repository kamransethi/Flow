/**
 * Edit an `ofk` fence on the OpenFlowKit canvas and apply it back (spec 174
 * P4, D9). The fence becomes a scratch `ofk-fence-*.openflow.json` canvas file
 * under the extension's global storage; "Apply to note" turns the canvas back
 * into OFK text and replaces the fence in the note.
 */
import { createHash } from "crypto";
import * as vscode from "vscode";
import type { OfkEngine } from "../core/graph/ofkEngine";
import { logWarn } from "../core/logger";
import {
  confirmModal,
  showError,
  showWarningWithActions,
} from "../features/notifications";
import { findOfkFenceRange } from "../shared/ofkFenceInfo";
import { OPENFLOW_CANVAS_VIEW_TYPE } from "./openflowCanvasConstants";

export interface OfkFenceSession {
  noteUri: vscode.Uri;
  /** The fence body as it was when the canvas was opened or last applied. */
  originalFenceText: string;
}

const sessions = new Map<string, OfkFenceSession>();

export const ofkFenceSessions = {
  get: (scratch: vscode.Uri): OfkFenceSession | undefined =>
    sessions.get(scratch.toString()),
  set: (scratch: vscode.Uri, session: OfkFenceSession): void => {
    sessions.set(scratch.toString(), session);
  },
  delete: (scratch: vscode.Uri): boolean => sessions.delete(scratch.toString()),
  clear: (): void => sessions.clear(),
};

/** A canvas created beside a note by `/canvas`; its diagram file is the origin. */
export interface OfkLinkedCanvasSession {
  noteUri: vscode.Uri;
  canvasUri: vscode.Uri;
}

const linkedSessions = new Map<string, OfkLinkedCanvasSession>();

export const ofkLinkedCanvasSessions = {
  get: (canvas: vscode.Uri): OfkLinkedCanvasSession | undefined =>
    linkedSessions.get(canvas.toString()),
  set: (canvas: vscode.Uri, originNote: vscode.Uri): void => {
    linkedSessions.set(canvas.toString(), {
      noteUri: originNote,
      canvasUri: canvas,
    });
  },
  delete: (canvas: vscode.Uri): boolean =>
    linkedSessions.delete(canvas.toString()),
  clear: (): void => linkedSessions.clear(),
};

export const APPLY_OPENFLOW_CANVAS_COMMAND = "flow.applyOpenflowCanvasToNote";

/** Scratch file name for one note and fence. */
function scratchName(noteUri: vscode.Uri, fenceText: string): string {
  const id = createHash("sha1")
    .update(noteUri.toString())
    .update("\0")
    .update(fenceText)
    .digest("hex")
    .slice(0, 12);
  return `ofk-fence-${id}.openflow.json`;
}

/** Convert `fenceText`, write the scratch canvas and open it beside. */
export async function openFenceOnCanvas(opts: {
  engine: OfkEngine;
  storageUri: vscode.Uri;
  noteUri: vscode.Uri;
  fenceText: string;
}): Promise<void> {
  const { engine, storageUri, noteUri, fenceText } = opts;
  let doc;
  try {
    doc = await engine.compileOfkToDocument(fenceText);
  } catch (err) {
    void showError(err, "Could not open the diagram on the canvas");
    return;
  }
  if (!doc) {
    void showWarningWithActions("This diagram has nothing to draw.");
    return;
  }
  const scratch = vscode.Uri.joinPath(
    storageUri,
    scratchName(noteUri, fenceText),
  );
  try {
    await vscode.workspace.fs.createDirectory(storageUri);
    await vscode.workspace.fs.writeFile(
      scratch,
      new TextEncoder().encode(JSON.stringify(doc, null, 2) + "\n"),
    );
  } catch (err) {
    void showError(err, "Could not write the canvas file");
    return;
  }
  ofkFenceSessions.set(scratch, { noteUri, originalFenceText: fenceText });
  await vscode.commands.executeCommand(
    "vscode.openWith",
    scratch,
    OPENFLOW_CANVAS_VIEW_TYPE,
    { viewColumn: vscode.ViewColumn.Beside },
  );
}

const count = (text: string): number => text.split("\n").length;

function changeSummary(before: string, after: string): string {
  const a = new Set(before.split("\n"));
  const changed = after
    .split("\n")
    .filter((l) => l.trim() && !a.has(l))
    .slice(0, 5)
    .map((l) => `  ${l.trim()}`);
  return [
    `Replace the diagram text in the note (${count(before)} lines before, ${count(after)} after).`,
    ...(changed.length ? ["Changed lines:", ...changed] : []),
  ].join("\n");
}

/** What `applyCanvasToNote` needs from the host. */
export interface ApplyDeps {
  engine: OfkEngine;
  /** Live text of the open canvas document, saved or not. */
  getCanvasText: (scratch: vscode.Uri) => string | undefined;
  /** Persist an open canvas document, clearing its dirty state. */
  saveCanvas?: (scratch: vscode.Uri) => Promise<boolean> | boolean;
}

/** Write the canvas at `scratch` back into its note's fence or diagram file. */
export async function applyCanvasToNote(
  scratch: vscode.Uri | undefined,
  deps: ApplyDeps,
): Promise<boolean> {
  if (!scratch) {
    void showWarningWithActions(
      "This canvas was not opened from a diagram in a note.",
    );
    return false;
  }
  const linked = ofkLinkedCanvasSessions.get(scratch);
  if (linked) {
    const canvasText = deps.getCanvasText(scratch);
    if (canvasText === undefined) return false;
    try {
      const saved = (await deps.saveCanvas?.(scratch)) === true;
      if (!saved) {
        await vscode.workspace.fs.writeFile(
          linked.canvasUri,
          new TextEncoder().encode(canvasText),
        );
      }
    } catch (err) {
      void showError(err, "Could not save the diagram");
      return false;
    }
    return true;
  }
  const session = ofkFenceSessions.get(scratch);
  if (!session) {
    void showWarningWithActions(
      "This canvas was not opened from a diagram in a note.",
    );
    return false;
  }
  const canvasText = deps.getCanvasText(scratch);
  if (canvasText === undefined) return false;
  let serialized;
  try {
    serialized = await deps.engine.serializeDocumentToOfk(
      JSON.parse(canvasText),
    );
  } catch (err) {
    void showError(err, "Could not turn the canvas into diagram text");
    return false;
  }
  if (!serialized) {
    void showWarningWithActions("The canvas has nothing to save as text.");
    return false;
  }
  const noteDoc = await vscode.workspace.openTextDocument(session.noteUri);
  const range = findOfkFenceRange(noteDoc.getText(), session.originalFenceText);
  if (!range) {
    void showWarningWithActions(
      "The diagram in the note changed since the canvas was opened; nothing was written.",
    );
    return false;
  }
  const losses = serialized.losses.length
    ? `\n\nThese can't be saved as text:\n${serialized.losses.map((l) => `  ${l}`).join("\n")}`
    : "";
  const ok = await confirmModal(
    changeSummary(range.body, serialized.text) + losses,
    "Apply to note",
    { severity: "info" },
  );
  if (!ok) return false;
  const body = serialized.text.replace(/\n+$/, "");
  const edit = new vscode.WorkspaceEdit();
  const replaceRange = new vscode.Range(
    new vscode.Position(range.bodyStart, 0),
    new vscode.Position(range.bodyEnd, 0),
  );
  edit.replace(session.noteUri, replaceRange, body + "\n");
  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    logWarn("ofk", "Applying the canvas to the note was rejected");
    void showWarningWithActions("The note could not be edited.");
    return false;
  }
  session.originalFenceText = body;
  return true;
}
