/**
 * Document model of the standalone spreadsheet custom editor (spec 196).
 *
 * The file on disk is the source of truth, but the IronCalc model lives in the
 * webview. The webview reports every change (`SPREADSHEET_DOCUMENT_CHANGED`);
 * `applyEdit` records it and fires `onDidChangeContent`, so VS Code owns the
 * dirty dot, Cmd/Ctrl+S, Revert, close prompts and hot-exit backups.
 */
import * as vscode from "vscode";
import { toErrorMessage } from "../../shared/errorUtils";
import { readXlsxAsIcBase64, writeIcBase64AsXlsx } from "./xlsxHost";

export type SpreadsheetFileFormat = "csv" | "tsv" | "xlsx";

export interface SpreadsheetFileState {
  csv: string;
  icBase64: string | null;
}

export interface SpreadsheetEditPayload {
  csv?: unknown;
  icBase64?: unknown;
}

function isTsv(filePath: string): boolean {
  return filePath.toLowerCase().endsWith(".tsv");
}
function isXlsx(filePath: string): boolean {
  return filePath.toLowerCase().endsWith(".xlsx");
}

export function spreadsheetFormatForPath(
  filePath: string,
): SpreadsheetFileFormat {
  if (isXlsx(filePath)) return "xlsx";
  return isTsv(filePath) ? "tsv" : "csv";
}

export class SpreadsheetDocument implements vscode.CustomDocument {
  private current: SpreadsheetFileState;
  private saved: SpreadsheetFileState;
  private loadErrorValue: string | null = null;
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeContent = this.changeEmitter.event;
  private readonly replaceEmitter =
    new vscode.EventEmitter<SpreadsheetFileState>();
  readonly onDidReplace = this.replaceEmitter.event;
  private readonly disposeEmitter = new vscode.EventEmitter<void>();
  readonly onDidDispose = this.disposeEmitter.event;

  private constructor(
    readonly uri: vscode.Uri,
    readonly format: SpreadsheetFileFormat,
    state: SpreadsheetFileState,
    saved: SpreadsheetFileState,
    loadError: string | null,
  ) {
    this.current = state;
    this.saved = saved;
    this.loadErrorValue = loadError;
  }

  static async open(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
  ): Promise<SpreadsheetDocument> {
    const format = spreadsheetFormatForPath(uri.fsPath);
    const empty: SpreadsheetFileState = { csv: "", icBase64: null };
    let disk = empty;
    let loadError: string | null = null;
    try {
      disk = await readFileState(uri, format);
    } catch (err) {
      loadError = toErrorMessage(err);
    }
    let current = disk;
    if (openContext.backupId) {
      try {
        const raw = await vscode.workspace.fs.readFile(
          vscode.Uri.parse(openContext.backupId),
        );
        const parsed = JSON.parse(
          new TextDecoder().decode(raw),
        ) as Partial<SpreadsheetFileState>;
        current = {
          csv: typeof parsed.csv === "string" ? parsed.csv : "",
          icBase64:
            typeof parsed.icBase64 === "string" ? parsed.icBase64 : null,
        };
        // Show recovered edits even if the file could not be read.
        if (!sameState(current, disk)) loadError = null;
      } catch {
        current = disk;
      }
    }
    return new SpreadsheetDocument(uri, format, current, disk, loadError);
  }

  get csv(): string {
    return this.current.csv;
  }

  get icBase64(): string | null {
    return this.current.icBase64;
  }

  get loadError(): string | null {
    return this.loadErrorValue;
  }

  get isDirty(): boolean {
    return (
      this.current.csv !== this.saved.csv ||
      this.current.icBase64 !== this.saved.icBase64
    );
  }

  applyEdit(payload: SpreadsheetEditPayload): boolean {
    let next: SpreadsheetFileState;
    if (this.format === "xlsx") {
      if (typeof payload.icBase64 !== "string") return false;
      next = { csv: this.current.csv, icBase64: payload.icBase64 };
    } else {
      if (typeof payload.csv !== "string") return false;
      next = { csv: payload.csv, icBase64: this.current.icBase64 };
    }
    if (
      next.csv === this.current.csv &&
      next.icBase64 === this.current.icBase64
    ) {
      return false;
    }
    this.current = next;
    this.changeEmitter.fire();
    return true;
  }

  async reloadFromDisk(): Promise<boolean> {
    try {
      const disk = await readFileState(this.uri, this.format);
      if (this.isDirty && !sameState(this.current, disk)) {
        // Keep recovered/unsaved edits visible; disk becomes the new baseline.
        this.saved = disk;
        this.loadErrorValue = null;
        this.replaceEmitter.fire(this.current);
        return true;
      }
      this.current = disk;
      this.saved = disk;
      this.loadErrorValue = null;
      this.replaceEmitter.fire(disk);
      return true;
    } catch (err) {
      this.loadErrorValue = toErrorMessage(err);
      this.replaceEmitter.fire(this.current);
      return false;
    }
  }

  async save(_cancellation?: vscode.CancellationToken): Promise<void> {
    await writeFileState(this.uri, this.format, this.current);
    this.saved = this.current;
    this.loadErrorValue = null;
  }

  async saveAs(
    target: vscode.Uri,
    _cancellation?: vscode.CancellationToken,
  ): Promise<void> {
    const targetFormat = spreadsheetFormatForPath(target.fsPath);
    if (targetFormat === "xlsx" && this.current.icBase64 === null) {
      throw new Error(
        "Saving as .xlsx needs the workbook data from the editor.",
      );
    }
    if (targetFormat !== "xlsx" && !this.current.csv) {
      throw new Error("Saving a workbook as CSV or TSV is not supported.");
    }
    await writeFileState(target, targetFormat, this.current);
    this.saved = this.current;
  }

  async revert(_cancellation?: vscode.CancellationToken): Promise<void> {
    try {
      const disk = await readFileState(this.uri, this.format);
      this.current = disk;
      this.saved = disk;
      this.loadErrorValue = null;
      this.replaceEmitter.fire(disk);
    } catch (err) {
      this.loadErrorValue = toErrorMessage(err);
      this.replaceEmitter.fire(this.current);
    }
  }

  async backup(
    destination: vscode.Uri,
    _cancellation?: vscode.CancellationToken,
  ): Promise<vscode.CustomDocumentBackup> {
    const raw = new TextEncoder().encode(
      JSON.stringify({
        format: this.format,
        csv: this.current.csv,
        icBase64: this.current.icBase64,
      }),
    );
    await vscode.workspace.fs.writeFile(destination, raw);
    return {
      id: destination.toString(),
      delete: () => {
        void Promise.resolve(vscode.workspace.fs.delete(destination)).catch(
          () => undefined,
        );
      },
    };
  }

  dispose(): void {
    this.disposeEmitter.fire();
    this.changeEmitter.dispose();
    this.replaceEmitter.dispose();
    this.disposeEmitter.dispose();
  }
}

function sameState(a: SpreadsheetFileState, b: SpreadsheetFileState): boolean {
  return a.csv === b.csv && a.icBase64 === b.icBase64;
}

async function readFileState(
  uri: vscode.Uri,
  format: SpreadsheetFileFormat,
): Promise<SpreadsheetFileState> {
  if (format === "xlsx") {
    return { csv: "", icBase64: readXlsxAsIcBase64(uri.fsPath) };
  }
  try {
    const bytes = await vscode.workspace.fs.readFile(uri);
    return { csv: Buffer.from(bytes).toString("utf8"), icBase64: null };
  } catch (err) {
    if (uri.scheme === "untitled") return { csv: "", icBase64: null };
    throw err;
  }
}

async function writeFileState(
  uri: vscode.Uri,
  format: SpreadsheetFileFormat,
  state: SpreadsheetFileState,
): Promise<void> {
  if (format === "xlsx") {
    writeIcBase64AsXlsx(uri.fsPath, state.icBase64 ?? "");
    return;
  }
  await vscode.workspace.fs.writeFile(uri, Buffer.from(state.csv, "utf8"));
}
