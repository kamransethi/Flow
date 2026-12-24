import { indexSettingsHandlers } from "../../../../editor/handlers/settings/indexSettingsHandler";
import { MessageType } from "../../../../shared/messageTypes";
import { makePanel } from "./settingsHandlerTestUtils";

const h = indexSettingsHandlers;

describe("indexSettingsHandlers", () => {
  it("reports an error while the indexer is not active", async () => {
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_INDEXER_GET_STATS](
      { type: MessageType.SETTINGS_INDEXER_GET_STATS },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_INDEXER_STATS_RESULT,
        error: "Indexer is not active. Enable it and reload.",
      },
    ]);
  });

  it("handles only the indexer messages (graph stats come from the Settings panel)", () => {
    expect(Object.keys(h).sort()).toEqual(
      [
        MessageType.SETTINGS_INDEXER_GET_STATS,
        MessageType.SETTINGS_INDEXER_REBUILD,
      ].sort(),
    );
  });
});
