/** @jest-environment node */
import * as vscode from "vscode";
import { DIAGRAM_FORMATS } from "../../shared/diagramRegistry.generated";
import {
  diagramOpenPlanForPath,
  openDiagramFile,
  planDiagramOpen,
} from "../../editor/diagramOpenRouter";

describe("diagram open router", () => {
  it("routes every registry row by interaction", async () => {
    for (const format of DIAGRAM_FORMATS) {
      const plan = planDiagramOpen(format.id);
      expect(plan).toEqual({
        formatId: format.id,
        target: format.interaction,
        viewType: format.fileEditor,
        externalApp: format.engine.kind === "external-app",
      });

      const openWith = jest.fn(async () => undefined);
      const openExternal = jest.fn(async () => undefined);
      const uri = vscode.Uri.file(`/ws/file${format.extensions[0] ?? ""}`);
      const opened = await openDiagramFile(uri, format.id, {
        openWith,
        openExternal,
      });
      if (format.interaction === "external") {
        expect(opened).toBe(true);
        expect(openExternal).toHaveBeenCalledWith(uri, format.id);
        expect(openWith).not.toHaveBeenCalled();
      } else {
        expect(opened).toBe(true);
        expect(openWith).toHaveBeenCalledWith(uri, format.fileEditor);
        expect(openExternal).not.toHaveBeenCalled();
      }
    }
  });

  it("resolves plans by file path", () => {
    expect(diagramOpenPlanForPath("/ws/arch.mmd")).toMatchObject({
      formatId: "mermaid",
      target: "text",
      viewType: "flow.diagram",
    });
    expect(diagramOpenPlanForPath("/ws/board.excalidraw")).toMatchObject({
      formatId: "excalidraw",
      target: "canvas",
      viewType: "flow.drawing",
    });
    expect(diagramOpenPlanForPath("/ws/board.openflow.json")).toMatchObject({
      formatId: "ofk-canvas",
      target: "canvas",
      viewType: "flow.openflowCanvas",
    });
    expect(diagramOpenPlanForPath("/ws/arch.drawio.svg")).toMatchObject({
      formatId: "drawio",
      target: "external",
      viewType: null,
      externalApp: true,
    });
    expect(diagramOpenPlanForPath("/ws/process.bpmn")).toMatchObject({
      formatId: "bpmn",
      target: "modeler",
      viewType: "flow.bpmn",
    });
    expect(diagramOpenPlanForPath("/ws/notes.md")).toBeNull();
  });
});
