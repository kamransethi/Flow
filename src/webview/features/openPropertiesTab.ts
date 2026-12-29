/**
 * Host → webview `OPEN_PROPERTIES_TAB`: open the Properties panel on a tab,
 * and with `runAudit` start the document audit (its findings appear in the
 * Issues tab). Sent by the Graph status item and the `audit.start` command
 * (spec 125).
 */

import {
  MessageType,
  type HostToWebviewPayloadMap,
} from "../../shared/messageTypes";
import { startDocumentAudit } from "../core/auditTrigger";
import { onHostMessage } from "../core/hostMessageRouter";
import {
  openInspector,
  requestInspectorWorkingDiff,
} from "../core/inspectorHost";
import type { InspectorTabId } from "../core/inspectorTabs";

type OpenPropertiesTabPayload =
  HostToWebviewPayloadMap[typeof MessageType.OPEN_PROPERTIES_TAB];

const TAB_IDS: readonly InspectorTabId[] = [
  "outline",
  "properties",
  "links",
  "issues",
  "ai",
];

function isTabId(value: unknown): value is InspectorTabId {
  return TAB_IDS.includes(value as InspectorTabId);
}

/**
 * Open the requested tab; an unknown tab opens Issues when an audit was
 * asked for and is ignored otherwise. The audit starts after the tab is
 * shown, so a freshly mounted Issues tab runs it once, not twice.
 */
export function handleOpenPropertiesTab(
  message: Partial<OpenPropertiesTabPayload>,
): void {
  const runAudit = message.runAudit === true;
  const tab = isTabId(message.tab) ? message.tab : runAudit ? "issues" : null;
  if (!tab) return;
  openInspector(tab);
  if (runAudit) startDocumentAudit();
  if (message.showWorkingDiff === true && tab === "properties") {
    requestInspectorWorkingDiff();
  }
}

onHostMessage(MessageType.OPEN_PROPERTIES_TAB, (message) =>
  handleOpenPropertiesTab(message),
);
