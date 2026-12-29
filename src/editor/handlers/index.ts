/**
 * Plugin barrel — collects all host handler plugins into a single array.
 *
 * MarkdownEditorProvider imports ALL_HANDLER_PLUGINS and registers them in a
 * loop. Adding a new handler requires only: (1) export a plugin from the
 * handler file, (2) add it to this barrel.
 *
 * Omitted files (no router registration function):
 *   - documentSyncHandler.ts — exports DocumentSync class only; provides state,
 *     not message routing.
 */

import type { HostPlugin } from "../hostPlugin";
import { plugin as agentReviewPlugin } from "./agentReviewHandler";
import { plugin as aiPlugin } from "./aiHandler";
import { plugin as auditPlugin } from "./auditHandler";
import { plugin as modelerPlugin } from "./modelerHandler";
import { plugin as diagramViewerPlugin } from "./diagramViewerHandler";
import { plugin as editorContextPlugin } from "./editorContextHandler";
import { plugin as editSavePlugin } from "./editSaveHandler";
import { plugin as clipboardPlugin } from "./clipboardHandler";
import { plugin as cliDiagramPlugin } from "./cliDiagramHandler";
import { plugin as embedExportPlugin } from "./embedExportHandler";
import { plugin as excalidrawPlugin } from "./excalidrawHandler";
import { plugin as filePlugin } from "./fileHandlers";
import { plugin as fileUrlPlugin } from "./fileUrlHandler";
import { plugin as gitPlugin } from "./gitHandlers";
import { plugin as gitSyncPlugin } from "./gitSyncHandler";
import { plugin as hostCommandPlugin } from "./hostCommandHandler";
import { plugin as iconPickerStatePlugin } from "./iconPickerStateHandler";
import { plugin as fileLinkPickerPlugin } from "./fileLinkPickerHandler";
import { plugin as flowChromePlugin } from "./flowChromeHandler";
import { plugin as imagePlugin } from "./imageHandlers";
import { plugin as linkedContentPlugin } from "./linkedContentHandler";
import { plugin as linkGuardianPlugin } from "./linkGuardianHandler";
import { plugin as localGraphPlugin } from "./localGraphHandler";
import { plugin as loggingPlugin } from "./loggingHandler";
import { plugin as navigationPlugin } from "./navigationViewHandler";
import { plugin as ofkPlugin } from "./ofkHandler";
import { plugin as openflowCanvasCreatePlugin } from "./openflowCanvasCreateHandler";
import { plugin as pastedPathPlugin } from "./pastedPathHandler";
import { plugin as settingsBridgePlugin } from "./settingsBridgeHandler";
import { plugin as spellCheckPlugin } from "./spellCheckHandlers";
import { plugin as spreadsheetPlugin } from "./spreadsheetHandler";
import { plugin as uiPlugin } from "./uiHandlers";
import { plugin as updateThemePlugin } from "./updateThemeHandler";
import { plugin as tableNamingPlugin } from "./tableNamingHandler";
import { plugin as wikilinkPlugin } from "./wikilinkHandler";

export const ALL_HANDLER_PLUGINS: readonly HostPlugin[] = [
  agentReviewPlugin,
  aiPlugin,
  auditPlugin,
  modelerPlugin,
  clipboardPlugin,
  cliDiagramPlugin,
  pastedPathPlugin,
  editSavePlugin,
  editorContextPlugin,
  embedExportPlugin,
  diagramViewerPlugin,
  excalidrawPlugin,
  filePlugin,
  fileUrlPlugin,
  gitPlugin,
  gitSyncPlugin,
  hostCommandPlugin,
  iconPickerStatePlugin,
  fileLinkPickerPlugin,
  flowChromePlugin,
  imagePlugin,
  linkedContentPlugin,
  linkGuardianPlugin,
  localGraphPlugin,
  loggingPlugin,
  navigationPlugin,
  ofkPlugin,
  openflowCanvasCreatePlugin,
  settingsBridgePlugin,
  spellCheckPlugin,
  spreadsheetPlugin,
  uiPlugin,
  tableNamingPlugin,
  updateThemePlugin,
  wikilinkPlugin,
];
