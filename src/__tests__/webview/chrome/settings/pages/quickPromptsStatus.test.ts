import { MessageType } from "../../../../../shared/messageTypes";
import { statusFromMessage } from "../../../../../webview/chrome/settings/pages/quickPromptsStatus";

const result = (extra: Record<string, unknown>) => ({
  type: MessageType.QUICK_PROMPTS_RESULT,
  ...extra,
});

describe("statusFromMessage", () => {
  it("maps ok results to a success line", () => {
    expect(statusFromMessage(result({ action: "save", ok: true }))).toEqual({
      kind: "success",
      action: "save",
      text: "Saved",
    });
  });

  it("describes what an import added and replaced", () => {
    expect(
      statusFromMessage(
        result({ action: "import", ok: true, added: 3, overwritten: 1 }),
      )?.text,
    ).toBe("Prompts imported: 3 added, 1 replaced");
    expect(
      statusFromMessage(result({ action: "import", ok: true }))?.text,
    ).toBe("Prompts imported");
  });

  it("names the exported file", () => {
    expect(
      statusFromMessage({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: true,
        path: "/Users/me/Documents/quick-prompts.json",
      })?.text,
    ).toBe("Prompts exported to quick-prompts.json");
    expect(
      statusFromMessage({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: true,
        path: "C:\\docs\\q.json",
      })?.text,
    ).toBe("Prompts exported to q.json");
  });

  it("maps failures to what happened, why and what to do", () => {
    expect(
      statusFromMessage(
        result({ action: "import", ok: false, error: "bad json" }),
      ),
    ).toEqual({
      kind: "error",
      action: "import",
      text: "Couldn't import prompts",
      reason: "bad json",
      hint: "Choose a JSON file exported from Quick prompts.",
    });
  });

  it("reports a failed export from the export reply", () => {
    expect(
      statusFromMessage({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: false,
        error: "read-only",
      }),
    ).toMatchObject({ kind: "error", action: "export", reason: "read-only" });
  });

  it("ignores a cancelled export and unrelated messages", () => {
    expect(
      statusFromMessage({
        type: MessageType.QUICK_PROMPTS_EXPORT_RESULT,
        ok: false,
        path: null,
      }),
    ).toBeNull();
    expect(statusFromMessage({ type: "other" })).toBeNull();
    expect(statusFromMessage(null)).toBeNull();
    expect(statusFromMessage(result({ ok: true }))).toBeNull();
  });
});
