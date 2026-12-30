import type { FeatureActivator } from "../../core/featureActivator";
import { registerWebview, unregisterWebview } from "../../core/webviewRegistry";
import { MarkdownEditorProvider } from "../../editor/MarkdownEditorProvider";
import { registerDiagramCustomEditors } from "../../editor/diagramCustomEditors";
import {
  MODELER_FORMATS,
  registerModelerTextEditor,
} from "../../editor/modelerPanel";
import {
  getOpenflowCanvasProvider,
  registerOpenflowCanvasEditor,
} from "../../editor/openflowCanvasProvider";
import { registerOfkFileEditor } from "../../editor/ofkFileEditor";
import { registerDiagramCliFileEditor } from "../../editor/diagramCliFileEditor";
import { registerOfficeEditor } from "../../editor/office/officeCustomEditor";
import { registerPdfEditor } from "../../editor/pdf/pdfCustomEditor";
import { registerHtmlOutlineEditor } from "../../editor/htmlOutlineEditor";
import { registerSpreadsheetFileEditor } from "../../editor/xlsx/xlsxCustomEditor";
import * as path from "path";
import * as vscode from "vscode";
import { loadOfkEngine } from "../../core/graph/ofkEngine";
import {
  APPLY_OPENFLOW_CANVAS_COMMAND,
  applyCanvasToNote,
} from "../../editor/ofkFenceCanvas";
import { getUpdateChecker } from "./updates";

/** The resource of the active editor tab (title-bar commands pass it, the palette does not). */
function activeTabUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  const uri = (input as { uri?: unknown } | undefined)?.uri;
  return uri instanceof vscode.Uri ? uri : undefined;
}

export const editorsActivator: FeatureActivator = {
  id: "editors",
  activate: ({ extensionContext: context, subscribe }) => {
    const provider = MarkdownEditorProvider.register(context, {
      registerWebview,
      unregisterWebview,
      getUpdateChecker,
    });
    subscribe(provider);

    subscribe(...registerDiagramCustomEditors(context));
    for (const format of MODELER_FORMATS) {
      subscribe(registerModelerTextEditor(context, format));
    }
    subscribe(...registerOpenflowCanvasEditor(context));
    // Spec 174 P4: write a fence-session canvas back into its note.
    subscribe(
      vscode.commands.registerCommand(
        APPLY_OPENFLOW_CANVAS_COMMAND,
        (uri?: vscode.Uri) =>
          applyCanvasToNote(uri ?? activeTabUri(), {
            engine: loadOfkEngine(
              path.join(context.extensionUri.fsPath, "dist", "side-bundles"),
            ),
            getCanvasText: (u) =>
              getOpenflowCanvasProvider()?.getDocumentText(u),
            saveCanvas: (u) =>
              getOpenflowCanvasProvider()?.saveDocument(u) ?? false,
          }),
      ),
    );
    subscribe(registerOfkFileEditor(context));
    subscribe(registerDiagramCliFileEditor(context));
    subscribe(registerSpreadsheetFileEditor(context));
    subscribe(registerPdfEditor(context));
    subscribe(registerOfficeEditor(context));
    subscribe(registerHtmlOutlineEditor(context));
  },
};
