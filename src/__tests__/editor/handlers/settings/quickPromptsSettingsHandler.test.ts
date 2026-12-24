jest.mock("../../../../features/ai/prompts", () => ({
  loadQuickPrompts: jest.fn(async () => [{ id: "p1", label: "Shorten" }]),
  saveQuickPrompts: jest.fn(async () => undefined),
  importQuickPrompts: jest.fn(),
  exportQuickPrompts: jest.fn(),
  resetToDefaults: jest.fn(async () => [{ id: "d1", label: "Default" }]),
}));

import type * as vscode from "vscode";
import * as prompts from "../../../../features/ai/prompts";
import { quickPromptsSettingsHandlers } from "../../../../editor/handlers/settings/quickPromptsSettingsHandler";
import { MessageType } from "../../../../shared/messageTypes";
import { makePanel } from "./settingsHandlerTestUtils";

const h = quickPromptsSettingsHandlers;
const context = {} as vscode.ExtensionContext;

describe("quickPromptsSettingsHandlers", () => {
  it("QUICK_PROMPTS_GET replies with the stored prompts", async () => {
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_GET](
      { type: MessageType.QUICK_PROMPTS_GET },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_DATA,
        prompts: [{ id: "p1", label: "Shorten" }],
      },
    ]);
  });

  it("QUICK_PROMPTS_SAVE persists the prompts and confirms", async () => {
    const { panel, posted } = makePanel();
    const toSave = [
      {
        name: "Expand",
        prompt: "Expand this",
        systemPrompt: "",
        icon: "sparkle",
        scope: "document" as const,
      },
    ];
    await h[MessageType.QUICK_PROMPTS_SAVE](
      { type: MessageType.QUICK_PROMPTS_SAVE, prompts: toSave },
      panel,
      context,
    );
    expect(prompts.saveQuickPrompts).toHaveBeenCalledWith(context, toSave);
    expect(posted).toEqual([
      { type: MessageType.QUICK_PROMPTS_SAVED },
      { type: MessageType.QUICK_PROMPTS_RESULT, action: "save", ok: true },
    ]);
  });

  it("QUICK_PROMPTS_SAVE echoes the delete action in its result", async () => {
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_SAVE](
      { type: MessageType.QUICK_PROMPTS_SAVE, prompts: [], action: "delete" },
      panel,
      context,
    );
    expect(posted[posted.length - 1]).toEqual({
      type: MessageType.QUICK_PROMPTS_RESULT,
      action: "delete",
      ok: true,
    });
  });

  it("QUICK_PROMPTS_SAVE reports a failed write as an error result", async () => {
    (prompts.saveQuickPrompts as jest.Mock).mockRejectedValueOnce(
      new Error("disk full"),
    );
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_SAVE](
      { type: MessageType.QUICK_PROMPTS_SAVE, prompts: [] },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "save",
        ok: false,
        error: "disk full",
      },
    ]);
  });

  it("QUICK_PROMPTS_SAVE refuses duplicate names without writing", async () => {
    (prompts.saveQuickPrompts as jest.Mock).mockClear();
    const p = {
      name: "Same",
      prompt: "x",
      systemPrompt: "",
      icon: "sparkle",
      scope: "document" as const,
    };
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_SAVE](
      { type: MessageType.QUICK_PROMPTS_SAVE, prompts: [p, { ...p }] },
      panel,
      context,
    );
    expect(prompts.saveQuickPrompts).not.toHaveBeenCalled();
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "save",
        ok: false,
        error: 'Two prompts are named "Same".',
      },
    ]);
  });

  it("QUICK_PROMPTS_SAVE reports a missing payload instead of staying silent", async () => {
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_SAVE](
      { type: MessageType.QUICK_PROMPTS_SAVE },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "save",
        ok: false,
        error: "The prompts to save were missing.",
      },
    ]);
  });

  it("QUICK_PROMPTS_GET reports a failed read as a load error", async () => {
    (prompts.loadQuickPrompts as jest.Mock).mockRejectedValueOnce(
      new Error("unreadable"),
    );
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_GET](
      { type: MessageType.QUICK_PROMPTS_GET },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "load",
        ok: false,
        error: "unreadable",
      },
    ]);
  });

  it("QUICK_PROMPTS_EXPORT reports the written path", async () => {
    (prompts.exportQuickPrompts as jest.Mock).mockResolvedValueOnce(
      "/tmp/q.json",
    );
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_EXPORT](
      { type: MessageType.QUICK_PROMPTS_EXPORT },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: true,
        path: "/tmp/q.json",
      },
    ]);
  });

  it("QUICK_PROMPTS_EXPORT reports a failed write with its reason", async () => {
    (prompts.exportQuickPrompts as jest.Mock).mockRejectedValueOnce(
      new Error("read-only"),
    );
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_EXPORT](
      { type: MessageType.QUICK_PROMPTS_EXPORT },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: false,
        error: "read-only",
      },
    ]);
  });

  it("QUICK_PROMPTS_RESET replies with the defaults and a result", async () => {
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_RESET](
      { type: MessageType.QUICK_PROMPTS_RESET },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_DATA,
        prompts: [{ id: "d1", label: "Default" }],
      },
      { type: MessageType.QUICK_PROMPTS_RESULT, action: "reset", ok: true },
    ]);
  });

  it("QUICK_PROMPTS_RESET reports failure", async () => {
    (prompts.resetToDefaults as jest.Mock).mockRejectedValueOnce(
      new Error("nope"),
    );
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_RESET](
      { type: MessageType.QUICK_PROMPTS_RESET },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "reset",
        ok: false,
        error: "nope",
      },
    ]);
  });

  it("QUICK_PROMPTS_IMPORT replies with merged data and a result", async () => {
    (prompts.importQuickPrompts as jest.Mock).mockResolvedValueOnce({
      merged: [{ id: "m1" }],
      added: ["a"],
      overwritten: [],
    });
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_IMPORT](
      { type: MessageType.QUICK_PROMPTS_IMPORT },
      panel,
      context,
    );
    expect(posted).toEqual([
      { type: MessageType.QUICK_PROMPTS_DATA, prompts: [{ id: "m1" }] },
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "import",
        ok: true,
        added: 1,
        overwritten: 0,
      },
    ]);
  });

  it("QUICK_PROMPTS_IMPORT reports failure inline", async () => {
    (prompts.importQuickPrompts as jest.Mock).mockRejectedValueOnce(
      new Error("bad json"),
    );
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_IMPORT](
      { type: MessageType.QUICK_PROMPTS_IMPORT },
      panel,
      context,
    );
    expect(posted).toEqual([
      {
        type: MessageType.QUICK_PROMPTS_RESULT,
        action: "import",
        ok: false,
        error: "bad json",
      },
    ]);
  });

  it("QUICK_PROMPTS_IMPORT stays silent when the picker is cancelled", async () => {
    (prompts.importQuickPrompts as jest.Mock).mockResolvedValueOnce(undefined);
    const { panel, posted } = makePanel();
    await h[MessageType.QUICK_PROMPTS_IMPORT](
      { type: MessageType.QUICK_PROMPTS_IMPORT },
      panel,
      context,
    );
    expect(posted).toEqual([]);
  });
});
