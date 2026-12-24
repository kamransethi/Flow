import { plugin } from "../../../editor/handlers/updateThemeHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import type { UpdateChecker } from "../../../services/updateChecker";
import { makeRouter } from "../../helpers/testProviderContext";

function makeUpdateChecker() {
  return {
    check: jest.fn(async () => undefined),
    openReleasePage: jest.fn(),
    dismiss: jest.fn(async () => undefined),
  };
}

function register(
  updateChecker: ReturnType<typeof makeUpdateChecker> | undefined,
) {
  const router = makeRouter();
  const ctx = {
    getUpdateChecker: () => updateChecker as unknown as UpdateChecker,
  } as HostPluginContext;
  plugin.register(router as unknown as MessageRouter, ctx);
  return router;
}

// The update handlers used to import getUpdateChecker from extension.ts,
// closing an import cycle (extension -> MarkdownEditorProvider -> handlers
// -> updateThemeHandler -> extension). They now get it from the plugin
// context, which also makes them testable.
describe("updateThemeHandler — update checker actions", () => {
  it("CHECK_FOR_UPDATE runs a non-silent check", async () => {
    const checker = makeUpdateChecker();
    await register(checker).dispatch(MessageType.CHECK_FOR_UPDATE, {}, {});
    expect(checker.check).toHaveBeenCalledWith(false);
  });

  it("START_UPDATE opens the release page", async () => {
    const checker = makeUpdateChecker();
    await register(checker).dispatch(MessageType.START_UPDATE, {}, {});
    expect(checker.openReleasePage).toHaveBeenCalled();
  });

  it("DISMISS_UPDATE dismisses the pending update", async () => {
    const checker = makeUpdateChecker();
    await register(checker).dispatch(MessageType.DISMISS_UPDATE, {}, {});
    expect(checker.dismiss).toHaveBeenCalled();
  });

  it("does nothing when no update checker is available", async () => {
    const router = register(undefined);
    await expect(
      router.dispatch(MessageType.CHECK_FOR_UPDATE, {}, {}),
    ).resolves.toBeUndefined();
  });
});
