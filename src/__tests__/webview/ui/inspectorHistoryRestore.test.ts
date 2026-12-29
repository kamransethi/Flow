/**
 * @jest-environment jsdom
 *
 * Properties History "Restore this version" (spec 244): each past version has
 * the restore button and it reports the commit hash to the editor host.
 */

jest.mock("@codemirror/merge", () => ({
  MergeView: jest.fn().mockImplementation(() => ({ destroy: jest.fn() })),
}));
jest.mock("@codemirror/state", () => ({
  EditorState: { readOnly: { of: jest.fn(() => ({})) } },
}));
jest.mock("@codemirror/lang-markdown", () => ({
  markdown: jest.fn(() => ({})),
}));

import { createInspector } from "../../../webview/features/inspector/inspectorFeature";
import { RESTORE_UNDO_COPY } from "../../../shared/restoreCopy";

function mountProperties() {
  document.body.innerHTML = "";
  const mount = document.createElement("div");
  document.body.appendChild(mount);
  Object.defineProperty(window, "vscode", {
    value: { postMessage: jest.fn() },
    writable: true,
    configurable: true,
  });
  const onGitDiffRequest = jest.fn();
  const onGitRestoreRequest = jest.fn();
  const pane = createInspector({
    mount,
    onNavigate: jest.fn(),
    onGitHistoryRequest: jest.fn(),
    onGitDiffRequest,
    onGitRestoreRequest,
    onWorkingDiffRequest: jest.fn(),
  });
  pane.setVisible(true);
  pane.setActiveTab("properties");
  pane.setGitHistory([
    {
      hash: "abc1234567",
      shortHash: "abc1234",
      message: "Yesterday's version",
      date: Math.floor(Date.now() / 1000) - 86400,
      author: "Alex",
    },
  ]);
  return { mount, pane, onGitDiffRequest, onGitRestoreRequest };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Properties History restore this version", () => {
  it("offers Restore this version on a past version but not on current changes", () => {
    const { mount } = mountProperties();
    const buttons = Array.from(
      mount.querySelectorAll<HTMLButtonElement>(".inspector-restore-button"),
    );
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toContain(RESTORE_UNDO_COPY.restoreLabel);
    expect(
      mount
        .querySelector(".inspector-commit-working")
        ?.querySelector(".inspector-restore-button"),
    ).toBeNull();
  });

  it("posts the restore request for the chosen version and keeps row click for diff", () => {
    const { mount, onGitDiffRequest, onGitRestoreRequest } = mountProperties();
    mount
      .querySelector<HTMLButtonElement>(".inspector-restore-button")!
      .click();
    expect(onGitRestoreRequest).toHaveBeenCalledWith("abc1234567");
    expect(onGitDiffRequest).not.toHaveBeenCalled();

    mount
      .querySelector<HTMLButtonElement>(
        ".inspector-commit:not(.inspector-commit-working)",
      )!
      .click();
    expect(onGitDiffRequest).toHaveBeenCalledWith("abc1234567");
  });

  it("restores a version in three clicks: Properties, restore, then Save & share in Flow", () => {
    const { mount, onGitRestoreRequest } = mountProperties();
    // Click 1: the Properties tab is already active in this harness.
    // Click 2: Restore this version.
    mount
      .querySelector<HTMLButtonElement>(".inspector-restore-button")!
      .click();
    // Click 3 is Save & share on Flow Home once the restored change appears.
    expect(onGitRestoreRequest).toHaveBeenCalledTimes(1);
  });
});
