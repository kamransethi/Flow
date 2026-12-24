/** @jest-environment jsdom */

let state: unknown;
const setState = jest.fn((next: unknown) => {
  state = next;
});

jest.mock("../../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ getState: () => state, setState }),
}));

import {
  readLastSettingsPage,
  resolveInitialPage,
  writeLastSettingsPage,
} from "../../../../webview/chrome/settings/settingsNavigation";

const IDS = ["editor", "ai", "media", "quick-prompts"];

beforeEach(() => {
  state = undefined;
  setState.mockClear();
});

describe("last visited settings page", () => {
  it("is written to the webview state next to existing state", () => {
    state = { other: 1 };
    writeLastSettingsPage("ai");
    expect(setState).toHaveBeenCalledWith({
      other: 1,
      settingsLastPage: "ai",
    });
    expect(readLastSettingsPage()).toBe("ai");
  });

  it("ignores a stored value that is not a page id", () => {
    state = { settingsLastPage: "<script>" };
    expect(readLastSettingsPage()).not.toBe("<script>");
  });
});

describe("resolveInitialPage", () => {
  it("prefers the explicit page, then the anchor's page, then the last visited", () => {
    state = { settingsLastPage: "media" };
    expect(resolveInitialPage({ page: "ai" }, IDS, "editor")).toBe("ai");
    expect(resolveInitialPage({ anchor: "x" }, IDS, "editor")).toBe("editor");
    expect(resolveInitialPage(undefined, IDS)).toBe("media");
  });

  it("falls back to the first page when the last visited one is gone", () => {
    state = { settingsLastPage: "indexer" };
    writeLastSettingsPage("not-a-page");
    expect(resolveInitialPage(undefined, ["editor", "ai"])).toBe("editor");
  });
});
