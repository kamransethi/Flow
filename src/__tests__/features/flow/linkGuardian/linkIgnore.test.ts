/** @jest-environment node */
import * as ignorePatterns from "../../../../shared/ignorePatterns";

let text = "docs/site/\nvendor/";
const listeners: Array<(c: { linkGuardianIgnore: string }) => void> = [];
const getExtensionConfig = jest.fn(() => ({ linkGuardianIgnore: text }));

jest.mock("../../../../config/extensionConfig", () => ({
  getExtensionConfig: () => getExtensionConfig(),
  onConfigChange: (l: (c: { linkGuardianIgnore: string }) => void) => {
    listeners.push(l);
    return { dispose: jest.fn() };
  },
}));

import {
  getLinkIgnore,
  ignoreMatchFor,
  isLinkIgnored,
  onDidChangeLinkIgnore,
} from "../../../../features/flow/linkGuardian/linkIgnore";

/** Change the setting the way VS Code does: new value, then the event. */
function setText(next: string): void {
  text = next;
  for (const l of [...listeners]) l({ linkGuardianIgnore: next });
}

describe("linkIgnore", () => {
  beforeEach(() => {
    setText("docs/site/\nvendor/");
  });

  it("answers from the setting text", () => {
    expect(isLinkIgnored("docs/site/a.md")).toBe(true);
    expect(isLinkIgnored("docs/b.md")).toBe(false);
    expect(ignoreMatchFor("vendor/x/y.md")).toEqual({
      ignored: true,
      pattern: "vendor/",
    });
  });

  it("reads the configuration once for many lookups (per-file hot path)", () => {
    isLinkIgnored("warm.md");
    getExtensionConfig.mockClear();
    for (let i = 0; i < 1000; i++) isLinkIgnored(`docs/n${i}.md`);
    expect(getExtensionConfig).not.toHaveBeenCalled();
  });

  it("caches the matcher per distinct text and rebuilds on change", () => {
    const spy = jest.spyOn(ignorePatterns, "createIgnoreMatcher");
    const first = getLinkIgnore();
    expect(getLinkIgnore()).toBe(first);
    const calls = spy.mock.calls.length;
    setText("other/");
    const second = getLinkIgnore();
    expect(second).not.toBe(first);
    expect(spy.mock.calls.length).toBe(calls + 1);
    expect(isLinkIgnored("other/a.md")).toBe(true);
    expect(isLinkIgnored("docs/site/a.md")).toBe(false);
    spy.mockRestore();
  });

  it("passes the platform case rule through", () => {
    const spy = jest.spyOn(ignorePatterns, "createIgnoreMatcher");
    setText("Case/");
    getLinkIgnore();
    expect(spy).toHaveBeenLastCalledWith("Case/", {
      caseInsensitive: process.platform !== "linux",
    });
    spy.mockRestore();
  });

  it("fires once per changed text with the skipped lines", () => {
    setText("a/");
    getLinkIgnore();
    const seen: Array<{ lines: number[] }> = [];
    onDidChangeLinkIgnore((c) =>
      seen.push({ lines: c.skipped.map((s) => s.line) }),
    );
    setText("a/"); // unrelated setting changed
    expect(seen).toEqual([]);
    setText("a/\n[\nb/");
    setText("a/\n[\nb/");
    expect(seen).toEqual([{ lines: [2] }]);
  });
});
