/**
 * Registry-driven open router for diagram/drawing files (spec 276 FR-008):
 * `interaction` decides whether a file opens in a Flow canvas editor, the
 * shared text workbench, a full-screen modeler or the external app handler.
 */

import * as vscode from "vscode";
import {
  diagramFormatById,
  diagramFormatForFilePath,
} from "../shared/diagramFormats";
import type { DiagramFormatId } from "../shared/diagramRegistry.generated";
import { showError } from "../core/notifications";

export type DiagramOpenTarget = "canvas" | "text" | "modeler" | "external";

export interface DiagramOpenPlan {
  formatId: DiagramFormatId;
  target: DiagramOpenTarget;
  viewType: string | null;
  externalApp: boolean;
}

export function planDiagramOpen(formatId: string): DiagramOpenPlan | null {
  const format = diagramFormatById(formatId);
  if (!format) return null;
  return {
    formatId: format.id as DiagramFormatId,
    target: format.interaction,
    viewType: format.fileEditor,
    externalApp: format.engine.kind === "external-app",
  };
}

export function diagramOpenPlanForPath(
  filePath: string,
): DiagramOpenPlan | null {
  const format = diagramFormatForFilePath(filePath);
  return format ? planDiagramOpen(format.id) : null;
}

export interface DiagramOpenDeps {
  openWith(uri: vscode.Uri, viewType: string): PromiseLike<void>;
  openExternal(uri: vscode.Uri, formatId: string): PromiseLike<void>;
}

export async function openDiagramFile(
  uri: vscode.Uri,
  formatId: string,
  deps: DiagramOpenDeps,
): Promise<boolean> {
  const plan = planDiagramOpen(formatId);
  if (!plan) return false;
  if (plan.target === "external" || plan.externalApp) {
    await deps.openExternal(uri, plan.formatId);
    return true;
  }
  if (!plan.viewType) return false;
  await deps.openWith(uri, plan.viewType);
  return true;
}

/** Open a Draw.io file through the installed extension, else VS Code's default viewer. */
export async function openDrawioExternal(uri: vscode.Uri): Promise<void> {
  try {
    try {
      await vscode.commands.executeCommand(
        "vscode.openWith",
        uri,
        "hediet.vscode-drawio",
        vscode.ViewColumn.Active,
      );
    } catch {
      await vscode.commands.executeCommand(
        "vscode.open",
        uri,
        vscode.ViewColumn.Active,
      );
    }
  } catch (err) {
    void showError(err, "Failed to open diagram");
  }
}
