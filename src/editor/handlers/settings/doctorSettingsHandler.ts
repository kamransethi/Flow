/**
 * Doctor diagnostics page — Settings panel message handlers.
 *
 * Extracted from SettingsPanel.ts's handleSettingsMessage switch; composed
 * into SETTINGS_MESSAGE_HANDLERS there, which both the standalone Settings
 * tab and the in-editor overlay (settingsBridgeHandler) dispatch through.
 */

import { MessageType } from "../../../shared/messageTypes";
import { runAllDoctorChecks } from "../../../services/doctorChecks";
import type { SettingsMessageHandlers } from "../../settingsPanelState";

export const doctorSettingsHandlers: SettingsMessageHandlers = {
  // ── Doctor: environment diagnostics ─────────────────────────────────────
  [MessageType.DOCTOR_RUN_CHECKS]: async (_msg, panel, _context) => {
    const results = (await runAllDoctorChecks()).map((c) => ({
      id: c.id,
      label: c.label,
      description: c.description,
      status: c.result.status,
      detail: c.result.detail,
      fixHint: c.result.fixHint,
      fix: c.result.fix,
      tools: c.result.tools,
    }));
    panel.webview.postMessage({
      type: MessageType.DOCTOR_CHECKS_RESULT,
      results,
    });
  },
};
