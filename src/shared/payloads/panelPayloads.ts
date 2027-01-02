/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * panelPayloads — one place that combines the message types and payload maps
 * of the standalone React panels (Skills Library, spec 157; Flow Home, spec
 * 160), so messageTypes.ts spreads and intersects a single module. Add the
 * next panel's `<AREA>_MESSAGE_TYPES` and payload maps here.
 */

import * as Skills from "./skillsPayloads";
import * as Home from "./homePayloads";
import * as Semantic from "./semanticPayloads";
import * as Ofk from "../ofkMessages";
import * as DiagramViewer from "./diagramViewerPayloads";
import * as TextDiagram from "./textDiagramPayloads";
import * as OfkCanvas from "./ofkCanvasPayloads";
import * as FlowStatus from "./flowStatusPayloads";
import * as CliDiagram from "./cliDiagramPayloads";
import * as Spreadsheet from "./spreadsheetPayloads";
import * as Sheet from "./sheetPayloads";
import * as Modeler from "./modelerPayloads";
import * as Excalidraw from "./excalidrawPayloads";
import * as OpenflowCanvasCreate from "./openflowCanvasCreatePayloads";

export const PANEL_MESSAGE_TYPES = {
  ...FlowStatus.FLOW_STATUS_MESSAGE_TYPES,
  ...Home.HOME_MESSAGE_TYPES,
  ...Skills.SKILLS_MESSAGE_TYPES,
  ...Semantic.SEMANTIC_MESSAGE_TYPES,
  ...Ofk.OFK_MESSAGE_TYPES,
  ...CliDiagram.CLI_DIAGRAM_MESSAGE_TYPES,
  ...Spreadsheet.SPREADSHEET_MESSAGE_TYPES,
  ...Sheet.SHEET_MESSAGE_TYPES,
  ...Modeler.MODELER_MESSAGE_TYPES,
  ...Excalidraw.EXCALIDRAW_MESSAGE_TYPES,
  ...DiagramViewer.DIAGRAM_VIEWER_MESSAGE_TYPES,
  ...TextDiagram.TEXT_DIAGRAM_MESSAGE_TYPES,
  ...OfkCanvas.OFK_CANVAS_MESSAGE_TYPES,
  ...OpenflowCanvasCreate.OPENFLOW_CANVAS_CREATE_MESSAGE_TYPES,
} as const;

export type PanelToHostPayloads = FlowStatus.FlowStatusWebviewToHostPayloads &
  Skills.SkillsWebviewToHostPayloads &
  Home.HomeWebviewToHostPayloads &
  Semantic.SemanticWebviewToHostPayloads &
  Ofk.OfkWebviewToHostPayloads &
  CliDiagram.CliDiagramWebviewToHostPayloads &
  Spreadsheet.SpreadsheetWebviewToHostPayloads &
  Sheet.SheetWebviewToHostPayloads &
  Modeler.ModelerWebviewToHostPayloads &
  Excalidraw.ExcalidrawWebviewToHostPayloads &
  DiagramViewer.DiagramViewerWebviewToHostPayloads &
  TextDiagram.TextDiagramWebviewToHostPayloads &
  OfkCanvas.OfkCanvasWebviewToHostPayloads &
  OpenflowCanvasCreate.OpenflowCanvasCreateWebviewToHostPayloads;

export type PanelToWebviewPayloads =
  FlowStatus.FlowStatusHostToWebviewPayloads &
    Sheet.SheetHostToWebviewPayloads &
    Skills.SkillsHostToWebviewPayloads &
    Home.HomeHostToWebviewPayloads &
    Semantic.SemanticHostToWebviewPayloads &
    Ofk.OfkHostToWebviewPayloads &
    CliDiagram.CliDiagramHostToWebviewPayloads &
    OfkCanvas.OfkCanvasHostToWebviewPayloads &
    OpenflowCanvasCreate.OpenflowCanvasCreateHostToWebviewPayloads &
    Modeler.ModelerHostToWebviewPayloads &
    Excalidraw.ExcalidrawHostToWebviewPayloads &
    DiagramViewer.DiagramViewerHostToWebviewPayloads &
    TextDiagram.TextDiagramHostToWebviewPayloads;
