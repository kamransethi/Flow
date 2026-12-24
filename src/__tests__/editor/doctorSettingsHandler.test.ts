import { handleSettingsMessage } from "../../editor/SettingsPanel";
import { MessageType } from "../../shared/messageTypes";
import {
  registerDoctorCheck,
  __resetDoctorChecksForTest,
} from "../../services/doctorChecks";

beforeEach(() => __resetDoctorChecksForTest());

describe("handleSettingsMessage — DOCTOR_RUN_CHECKS", () => {
  it("posts DOCTOR_CHECKS_RESULT with every registered check's result", async () => {
    registerDoctorCheck({
      id: "x",
      label: "X",
      description: "Describes X",
      priority: 1,
      run: async () => ({ status: "pass", detail: "ok" }),
    });
    const panel = { webview: { postMessage: jest.fn() } };

    await handleSettingsMessage(
      { type: MessageType.DOCTOR_RUN_CHECKS },
      panel as any,
    );

    expect(panel.webview.postMessage).toHaveBeenCalledWith({
      type: MessageType.DOCTOR_CHECKS_RESULT,
      results: [
        {
          id: "x",
          label: "X",
          description: "Describes X",
          status: "pass",
          detail: "ok",
          fixHint: undefined,
          fix: undefined,
        },
      ],
    });
  });
});

describe("handleSettingsMessage — doctor fix actions", () => {
  it("forwards a check's fix commands to the page", async () => {
    const fix = { commands: ["brew trust a/b"], docsUrl: "https://e.test" };
    registerDoctorCheck({
      id: "y",
      label: "Y",
      description: "d",
      priority: 1,
      run: async () => ({ status: "fail", detail: "bad", fix }),
    });
    const panel = { webview: { postMessage: jest.fn() } };

    await handleSettingsMessage(
      { type: MessageType.DOCTOR_RUN_CHECKS },
      panel as any,
    );

    const { results } = panel.webview.postMessage.mock.calls[0][0];
    expect(results[0].fix).toEqual(fix);
  });
});
