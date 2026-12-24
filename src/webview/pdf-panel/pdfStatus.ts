import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { createPanelStatus } from "../core/uiDomFields";
import type { PanelShellHandle } from "../core/uiDomPanels";

/** Fatal PDF open error with Retry, which asks the host to resend the file. */
export function showPdfOpenError(
  shell: PanelShellHandle,
  message: string,
  title: string,
  onRetry: () => void,
): void {
  shell.setStatus(
    createPanelStatus({
      state: "error",
      title,
      description: message,
      action: {
        label: "Retry",
        onClick: () => {
          onRetry();
          postTypedMessage(MessageType.PDF_PANEL_READY, {});
        },
      },
    }),
  );
}
