import { semanticSettingsHandlers } from "../../../../editor/handlers/settings/semanticSettingsHandler";
import {
  setSemanticIndexAccess,
  type SemanticIndexAccess,
} from "../../../../editor/settingsPanelState";
import { MessageType } from "../../../../shared/messageTypes";
import {
  SEMANTIC_MODEL,
  type SemanticIndexStatus,
} from "../../../../shared/semanticModel";
import { makePanel } from "./settingsHandlerTestUtils";

jest.mock("../../../../core/logger", () => ({ logWarn: jest.fn() }));

const h = semanticSettingsHandlers;

const READY: SemanticIndexStatus = {
  phase: "ready",
  files: 12,
  chunks: 80,
  sizeBytes: 2048,
  model: SEMANTIC_MODEL.id,
};

type FakeAccess = SemanticIndexAccess & {
  rebuild: jest.Mock;
  deleteIndex: jest.Mock;
  openFolder: jest.Mock;
};

function makeAccess(overrides: Partial<SemanticIndexAccess> = {}): FakeAccess {
  let status: SemanticIndexStatus = READY;
  const access: FakeAccess = {
    getStatus: () => status,
    onDidChange: () => () => undefined,
    rebuild: jest.fn(async () => {
      status = { ...READY, phase: "indexing" };
    }),
    deleteIndex: jest.fn(async () => {
      status = { ...READY, phase: "off", files: 0, chunks: 0 };
    }),
    openFolder: jest.fn(async () => undefined),
  };
  return Object.assign(access, overrides);
}

describe("semanticSettingsHandlers", () => {
  afterEach(() => setSemanticIndexAccess(undefined));

  it("reports an off status while the service is absent", async () => {
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_SEMANTIC_GET_STATUS](
      { type: MessageType.SETTINGS_SEMANTIC_GET_STATUS },
      panel,
    );
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_SEMANTIC_STATUS,
        phase: "off",
        files: 0,
        chunks: 0,
        sizeBytes: 0,
        model: SEMANTIC_MODEL.id,
      },
    ]);
  });

  it("reports the service's status", async () => {
    setSemanticIndexAccess(makeAccess());
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_SEMANTIC_GET_STATUS](
      { type: MessageType.SETTINGS_SEMANTIC_GET_STATUS },
      panel,
    );
    expect(posted).toEqual([
      { type: MessageType.SETTINGS_SEMANTIC_STATUS, ...READY },
    ]);
  });

  it("rebuilds and replies with the fresh status", async () => {
    const access = makeAccess();
    setSemanticIndexAccess(access);
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_SEMANTIC_REBUILD](
      { type: MessageType.SETTINGS_SEMANTIC_REBUILD },
      panel,
    );
    expect(access.rebuild).toHaveBeenCalledTimes(1);
    expect(posted).toEqual([
      {
        type: MessageType.SETTINGS_SEMANTIC_STATUS,
        ...READY,
        phase: "indexing",
      },
    ]);
  });

  it("deletes without asking again and replies with the fresh status", async () => {
    const access = makeAccess();
    setSemanticIndexAccess(access);
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_SEMANTIC_DELETE](
      { type: MessageType.SETTINGS_SEMANTIC_DELETE },
      panel,
    );
    expect(access.deleteIndex).toHaveBeenCalledTimes(1);
    expect(posted).toEqual([
      expect.objectContaining({ phase: "off", files: 0 }),
    ]);
  });

  it("reports a failed action as an error status", async () => {
    setSemanticIndexAccess(
      makeAccess({
        rebuild: jest.fn(async () => {
          throw new Error("disk full");
        }),
      }),
    );
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_SEMANTIC_REBUILD](
      { type: MessageType.SETTINGS_SEMANTIC_REBUILD },
      panel,
    );
    expect(posted).toEqual([
      expect.objectContaining({ phase: "error", error: "disk full" }),
    ]);
  });

  it("opens the index folder", async () => {
    const access = makeAccess();
    setSemanticIndexAccess(access);
    const { panel, posted } = makePanel();
    await h[MessageType.SETTINGS_SEMANTIC_OPEN_FOLDER](
      { type: MessageType.SETTINGS_SEMANTIC_OPEN_FOLDER },
      panel,
    );
    expect(access.openFolder).toHaveBeenCalledTimes(1);
    expect(posted).toEqual([]);
  });
});
