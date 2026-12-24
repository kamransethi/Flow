/**
 * Shared Flow chrome host bridge: the editor plugin answers FLOW_STATUS_REQUEST
 * with the current snapshot, and the panel bridge persists theme keys from
 * UPDATE_SETTING without accepting unrelated settings.
 */
jest.mock("../../../core/logger", () => ({
  logWarn: jest.fn(),
  logInfo: jest.fn(),
  logError: jest.fn(),
}));
jest.mock("../../../features/flowStatusBar", () => ({
  broadcastFlowStatus: jest.fn(),
}));

import * as config from "../../../config/extensionConfig";
import { broadcastFlowStatus } from "../../../features/flowStatusBar";
import { handleFlowChromeMessage } from "../../../editor/flowChromeBridge";
import { plugin } from "../../../editor/handlers/flowChromeHandler";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import { MessageType } from "../../../shared/messageTypes";
import { makeRouter } from "../../helpers/testProviderContext";

function register() {
  const router = makeRouter();
  plugin.register(router as unknown as MessageRouter, {} as HostPluginContext);
  return router;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("flowChromeHandler", () => {
  it("registers FLOW_STATUS_REQUEST and broadcasts the snapshot", async () => {
    const router = register();
    expect(router.handlers.has(MessageType.FLOW_STATUS_REQUEST)).toBe(true);
    await router.dispatch(
      MessageType.FLOW_STATUS_REQUEST,
      { type: MessageType.FLOW_STATUS_REQUEST },
      {},
    );
    expect(broadcastFlowStatus).toHaveBeenCalledTimes(1);
  });

  it("answers FLOW_STATUS_REQUEST from the shared panel bridge too", () => {
    expect(
      handleFlowChromeMessage({ type: MessageType.FLOW_STATUS_REQUEST }),
    ).toBe(true);
    expect(broadcastFlowStatus).toHaveBeenCalledTimes(1);
  });

  it("persists only theme and themePreset settings, normalizing values", () => {
    const update = jest
      .spyOn(config, "updateExtensionConfigValue")
      .mockResolvedValue(undefined);

    expect(
      handleFlowChromeMessage({
        type: MessageType.UPDATE_SETTING,
        key: "flow.themePreset",
        value: "rose-lumiere",
      }),
    ).toBe(true);
    expect(update).toHaveBeenLastCalledWith("themePreset", "rose-lumiere");

    handleFlowChromeMessage({
      type: MessageType.UPDATE_SETTING,
      key: "flow.themePreset",
      value: "sepia",
    });
    expect(update).toHaveBeenLastCalledWith("themePreset", "flow");

    handleFlowChromeMessage({
      type: MessageType.UPDATE_SETTING,
      key: "flow.theme",
      value: "dark",
    });
    expect(update).toHaveBeenLastCalledWith("theme", "dark");

    handleFlowChromeMessage({
      type: MessageType.UPDATE_SETTING,
      key: "flow.theme",
      value: "evening",
    });
    expect(update).toHaveBeenLastCalledWith("theme", "evening");

    handleFlowChromeMessage({
      type: MessageType.UPDATE_SETTING,
      key: "flow.theme",
      value: "sepia",
    });
    expect(update).toHaveBeenLastCalledWith("theme", "light");

    handleFlowChromeMessage({
      type: MessageType.UPDATE_SETTING,
      key: "flow.editorWidth",
      value: 999,
    });
    expect(update).toHaveBeenCalledTimes(5);
    expect(handleFlowChromeMessage({ type: "unknown", key: "x" })).toBe(false);
  });
});
