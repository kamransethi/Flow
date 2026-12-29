/**
 * Flow Spreadsheet Panel — React shell.
 *
 * Wraps the IronCalc workbook component with:
 *  - PanelShell header: help (codicon), and Cancel / Apply to note only when
 *    opened from a block in a note; a file opened from the Explorer gets Save
 *  - VS Code message bridge (save → SPREADSHEET_SAVED)
 *
 * IronCalc's own UI (right-click context menus, keyboard shortcuts,
 * clipboard, undo/redo, formula autocomplete/signature help, selection
 * chrome) is used as-is — no interception layer. This keeps the editing
 * experience identical to stock IronCalc (@ironcalc/workbook).
 */

import { useEffect, useRef, useState, useCallback, memo } from "react";
import { IronCalc, type Model } from "@ironcalc/workbook";
import { useIronCalcModel } from "./useIronCalcModel";
import {
  exportCsvFromModel,
  exportMetaFromModel,
  type SheetMeta,
} from "./csvModelBridge";
import { TSV_DELIMITER } from "../utils/sheetCsv";
import { bytesToBase64 } from "../extensions/contentRenderers/ironCalcEmbed";
import { FUNCTION_REGISTRY } from "./formulaAutocomplete";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { getVscodeApi } from "../utils/vscodeApi";
import { PanelShell } from "../components/PanelShell";
import { PanelStatus } from "../components/PanelStatus";
import { InlineError } from "../components/InlineError";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { Dialog } from "../components/Dialog";
import { splitPanelTitle } from "../shared/panelTitle";

const vscode = getVscodeApi();

const FORMULA_CATEGORIES = [
  "Math",
  "Statistical",
  "Logical",
  "Text",
  "Lookup",
  "Date & Time",
  "Financial",
  "Information",
] as const;

interface Props {
  csv: string;
  meta: SheetMeta | null;
  /** Source format of the linked file. Defaults to "csv" when omitted. */
  format?: "csv" | "tsv" | "xlsx";
  /** Base64 IronCalc ic bytes, present only when format is "xlsx". */
  icBase64?: string | null;
  requestId: string;
  /**
   * True when the panel edits a file opened from the Explorer rather than a
   * markdown block's sidecar: there is nothing to return to, so Cancel is
   * hidden and Save writes the file in place.
   */
  standalone?: boolean;
  /** Panel title; defaults to the generic product name. */
  title?: string;
  wasmUri: string;
  theme: string;
  /** Why the host could not read the file; renders Retry. */
  loadError?: string;
}

/**
 * Memoised IronCalc wrapper.
 *
 * Without memo, every parent re-render (e.g. status message timers) would
 * re-render IronCalc too — which resets the cell editor and makes the "="
 * the user just typed disappear from the cell.
 *
 * @ironcalc/workbook 0.8.x removed the `refreshId` prop IronCalc used to
 * accept for "re-render after a programmatic model mutation" done outside
 * IronCalc's own UI. There is no replacement API for that in this version,
 * so `refreshId` is used as a React `key` instead: bumping it remounts
 * IronCalc, which reliably reflects the mutated model. It only changes on
 * explicit bumpRefresh() calls, not on every parent re-render.
 */
const IronCalcStable = memo(function IronCalcStable({
  model,
  refreshId,
}: {
  model: Model;
  refreshId: number;
}) {
  return <IronCalc key={refreshId} model={model} />;
});

export function SpreadsheetApp({
  csv,
  meta,
  format = "csv",
  icBase64 = null,
  requestId,
  standalone = false,
  title,
  wasmUri,
  loadError,
}: Props) {
  const { model, refreshId, error, retry } = useIronCalcModel(
    csv,
    wasmUri,
    meta,
    icBase64,
    format,
    Boolean(loadError),
  );
  const [showHelp, setShowHelp] = useState(false);

  const serializeModel = useCallback(() => {
    if (!model) return null;
    return {
      // A first-sheet CSV rendering is the persisted content for "csv"; for
      // "xlsx" the authoritative content is icBase64 (IronCalc's own binary
      // form, which keeps every style a CSV rendering would flatten away).
      csv: exportCsvFromModel(model, format === "tsv" ? TSV_DELIMITER : ","),
      meta: exportMetaFromModel(model),
      format,
      icBase64: format === "xlsx" ? bytesToBase64(model.toBytes()) : null,
    };
  }, [model, format]);

  // ── Ctrl/Cmd+S ────────────────────────────────────────────────────────────
  // Flow-specific: saves back to the linked file. Not an IronCalc concept, so
  // this is not "custom UI duplicating a native feature".
  const doSave = useCallback(() => {
    const snapshot = serializeModel();
    if (!snapshot) return;
    vscode?.postMessage({
      type: MessageType.SPREADSHEET_PANEL_SAVE,
      requestId,
      ...snapshot,
    });
  }, [serializeModel, requestId]);

  useEffect(() => {
    if (standalone) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        doSave();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [doSave, standalone]);

  // Standalone file mode: report model edits so VS Code marks the tab dirty
  // and owns Save / Revert / close prompts.
  const lastReportedRef = useRef<string | null>(null);
  const reportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!standalone || !model) return;
    const keyOf = (snapshot: NonNullable<ReturnType<typeof serializeModel>>) =>
      snapshot.format === "xlsx" ? (snapshot.icBase64 ?? "") : snapshot.csv;
    const initial = serializeModel();
    lastReportedRef.current = initial ? keyOf(initial) : null;
    const report = () => {
      const snapshot = serializeModel();
      if (!snapshot) return;
      const key = keyOf(snapshot);
      if (lastReportedRef.current === null) {
        lastReportedRef.current = key;
        return;
      }
      if (key === lastReportedRef.current) return;
      lastReportedRef.current = key;
      postTypedMessage(MessageType.SPREADSHEET_DOCUMENT_CHANGED, {
        ...snapshot,
        meta: snapshot.meta as Record<string, unknown> | null,
      });
    };
    const schedule = () => {
      if (reportTimerRef.current) clearTimeout(reportTimerRef.current);
      reportTimerRef.current = setTimeout(() => {
        reportTimerRef.current = null;
        report();
      }, 0);
    };
    const flush = () => {
      if (reportTimerRef.current) {
        clearTimeout(reportTimerRef.current);
        reportTimerRef.current = null;
      }
      report();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        doSave();
      } else schedule();
    };
    const onLeave = () => flush();
    const events: Array<[string, EventListener]> = [
      ["keydown", onKey as EventListener],
      ["pointerup", schedule],
      ["input", schedule],
      ["change", schedule],
      ["pagehide", onLeave],
      ["beforeunload", onLeave],
    ];
    for (const [name, listener] of events) {
      document.addEventListener(name, listener, true);
    }
    return () => {
      for (const [name, listener] of events) {
        document.removeEventListener(name, listener, true);
      }
      flush();
    };
  }, [standalone, model, serializeModel, doSave]);

  const { title: panelTitle, fileName } = splitPanelTitle(title, "Spreadsheet");

  if (loadError) {
    return (
      <PanelShell
        title="Spreadsheet"
        fileName={fileName}
        mark="file-xls"
        items={[]}
        status={
          <InlineError
            message="This spreadsheet could not be opened"
            reason={loadError}
            hint="Check that the file is readable and not locked, then choose Retry."
            onRetry={() =>
              postTypedMessage(MessageType.SPREADSHEET_PANEL_RETRY, {})
            }
          />
        }
      >
        <div id="ironcalc-root" data-ironcalc-container />
      </PanelShell>
    );
  }

  return (
    <>
      <PanelShell
        title={panelTitle}
        fileName={fileName}
        mark="file-xls"
        items={[
          {
            id: "help",
            slot: "help",
            tier: "standard",
            rank: 10,
            menuGroup: "Help",
            label: "Formula reference",
            icon: "question",
            content: (
              <IconButton
                icon="question"
                label="Formula reference"
                onClick={() => setShowHelp(true)}
              />
            ),
          },
          ...(!standalone
            ? [
                {
                  id: "note.cancel",
                  slot: "actions" as const,
                  tier: "standard" as const,
                  rank: 100,
                  menuGroup: "Note",
                  label: "Cancel",
                  content: (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        vscode?.postMessage({
                          type: MessageType.SPREADSHEET_PANEL_CANCEL,
                        });
                      }}
                    >
                      Cancel
                    </Button>
                  ),
                },
              ]
            : []),
          {
            id: "note.save",
            slot: "actions",
            tier: "commit",
            menuGroup: "Note",
            label: standalone ? "Save" : "Apply to note",
            icon: "check",
            content: (
              <Button
                variant="primary"
                onClick={doSave}
                disabled={!model}
                disabledReason={
                  model
                    ? undefined
                    : error
                      ? "The spreadsheet engine could not load"
                      : "The spreadsheet engine is still loading"
                }
              >
                {standalone ? "Save" : "Apply to note"}
              </Button>
            ),
          },
        ]}
        status={
          error ? (
            <InlineError
              message="The spreadsheet engine could not load"
              reason={error}
              hint="Check the Flow installation, then retry."
              onRetry={retry}
            />
          ) : model ? null : (
            <PanelStatus state="loading" title="Loading spreadsheet engine…" />
          )
        }
      >
        <div id="ironcalc-root" data-ironcalc-container>
          {model ? (
            <IronCalcStable model={model} refreshId={refreshId} />
          ) : null}
        </div>
      </PanelShell>

      {/* ── Formula reference (shared Dialog: Escape or Close, never the backdrop) ── */}
      <Dialog
        open={showHelp}
        title="Formula reference"
        size="lg"
        cancelLabel="Close"
        onCancel={() => setShowHelp(false)}
      >
        <p className="sheet-help-intro">
          Spreadsheets use IronCalc. It supports fewer functions than Excel, and
          array formulas and macros are not supported.
        </p>
        <div className="sheet-help-body">
          {FORMULA_CATEGORIES.map((cat) => {
            const fns = Object.entries(FUNCTION_REGISTRY).filter(
              ([, m]) => m.category === cat,
            );
            if (fns.length === 0) return null;
            return (
              <div key={cat} className="sheet-help-category">
                <h3>{cat}</h3>
                {fns.map(([name, m]) => (
                  <div key={name} className="sheet-help-row">
                    <code>{m.signature}</code>
                    <span>{m.description}</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}
