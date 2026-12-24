/**
 * Error-card model for registry CLI diagram fences and the preview-first file
 * editor. A missing CLI points at the tool's download page and offers Check
 * again so the user installs it themselves.
 */

import type { CliDiagramError } from "../../shared/cliDiagramTypes";

export interface CliDiagramErrorAction {
  label: string;
  onClick: () => void;
  variant?: "secondary" | "ghost";
}

export interface CliDiagramErrorModel {
  message: string;
  reason?: string;
  hint?: string;
  detail?: string;
  actions: CliDiagramErrorAction[];
}

export interface CliDiagramErrorCallbacks {
  onOpenDocs: () => void;
  onCheckAgain: () => void;
  onRetryRender?: () => void;
  onEditDiagram?: () => void;
}

export function cliDiagramErrorModel(
  error: CliDiagramError,
  callbacks: CliDiagramErrorCallbacks,
): CliDiagramErrorModel {
  if (error.code !== "not-installed") {
    const action = callbacks.onEditDiagram
      ? {
          label: "Edit diagram",
          onClick: callbacks.onEditDiagram,
          variant: "secondary" as const,
        }
      : callbacks.onRetryRender
        ? {
            label: "Retry",
            onClick: callbacks.onRetryRender,
            variant: "secondary" as const,
          }
        : null;
    return {
      message: error.message,
      reason: error.reason,
      hint: callbacks.onEditDiagram
        ? "Fix the source, then apply the edit to render again."
        : "The preview updates as you type.",
      detail: error.detail,
      actions: action ? [action] : [],
    };
  }

  const actions: CliDiagramErrorAction[] = [
    { label: "Check again", onClick: callbacks.onCheckAgain, variant: "ghost" },
  ];
  if (error.docsUrl) {
    actions.push({
      label: "Open download page",
      onClick: callbacks.onOpenDocs,
      variant: "secondary",
    });
  }
  return {
    message: error.message,
    reason: error.reason,
    hint: error.docsUrl
      ? "Install it from the download page or your package manager, then choose Check again."
      : "Install it, then choose Check again.",
    detail: error.detail,
    actions,
  };
}
