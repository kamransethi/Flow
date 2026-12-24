/**
 * Engine-generic modeler panel primitives (spec 196): panel mode, disabled
 * reason idiom and the mount/theme/post bridge. The React chrome lives in
 * `components/ModelerPanel.tsx`; document sync lives in `modelerPanelSync.ts`.
 */
import { Fragment, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { initFlowTheme } from "../shared/flowTheme";
import { postVsCodeMessage } from "../utils/vscodeApi";

export type ModelerPanelMode = "file" | "block";

export const MODELER_LOADING_REASON = "The diagram is still loading";

/** Toolbar state idiom: an unavailable action explains why it is disabled. */
export function modelerDisabledReason(ready: boolean, reason: string): string {
  return ready ? reason : MODELER_LOADING_REASON;
}

/** Mount a modeler panel entry: theme init, root lookup, VS Code post bridge. */
export function mountModelerRoot(
  init: { theme: string },
  render: (post: (message: unknown) => void) => ReactNode,
): void {
  initFlowTheme(init.theme);
  const container = document.getElementById("root");
  if (!container) throw new Error("Modeler Panel: #root not found");
  createRoot(container).render(
    createElement(
      Fragment,
      null,
      render((message) => postVsCodeMessage(message)),
    ),
  );
}
