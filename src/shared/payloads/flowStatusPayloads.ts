/**
 * Shared Flow status bar messages (ADR 0017). Spread into `MessageType` and
 * the payload maps via `panelPayloads.ts`.
 */
import type { FlowStatusbarSnapshot } from "../flowStatusbar";

export const FLOW_STATUS_MESSAGE_TYPES = {
  /** Webview → host: send the current shared Flow status snapshot. */
  FLOW_STATUS_REQUEST: "flow.statusRequest",
  /** Host → webview: shared Flow status items + transient success flash. */
  FLOW_STATUS_UPDATE: "flow.statusUpdate",
} as const;

export type FlowStatusWebviewToHostPayloads = {
  [FLOW_STATUS_MESSAGE_TYPES.FLOW_STATUS_REQUEST]: Record<string, never>;
};

export type FlowStatusHostToWebviewPayloads = {
  [FLOW_STATUS_MESSAGE_TYPES.FLOW_STATUS_UPDATE]: {
    snapshot: FlowStatusbarSnapshot;
  };
};
