/**
 * Flow status bar contract shared by the host presenters and every webview.
 *
 * The host owns the state (`FlowStatusState` + transient success flash) and
 * broadcasts a plain JSON snapshot; the shared webview status bar renders it
 * and routes clicks back through the host-command bridge.
 */

export type FlowStatusItemId =
  "flow.status.graph" | "flow.status.writing" | "flow.status.updates";

export type StatusBackground =
  | "statusBarItem.warningBackground"
  | "statusBarItem.errorBackground"
  | "statusBarItem.remoteBackground";

export interface StatusCommand {
  command: string;
  arguments?: unknown[];
}

export interface StatusItemPresentation {
  visible: boolean;
  /** Inline label with `$(icon)` markers, e.g. `$(warning) 2 broken links`. */
  text: string;
  /** Plain/markdown summary shown as the item tooltip. */
  tooltip: string;
  command?: StatusCommand;
  background?: StatusBackground;
}

export interface FlowStatusFlash {
  id: number;
  message: string;
  command: string;
}

export interface FlowStatusbarSnapshot {
  items: Partial<Record<FlowStatusItemId, StatusItemPresentation>>;
  flash?: FlowStatusFlash;
}
