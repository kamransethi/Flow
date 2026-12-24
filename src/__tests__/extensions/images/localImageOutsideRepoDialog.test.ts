/** @jest-environment jsdom */

import { showLocalImageOutsideRepoDialog } from "../../../webview/features/image/localImageOutsideRepoDialog";
import {
  getRememberedFolder,
  setRememberedFolder,
} from "../../../webview/features/image/confirmation";

import {
  cancelButton,
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  primaryButton,
  tick,
} from "../../helpers/flowDialogContract";

jest.mock("../../../webview/features/image/confirmation", () => ({
  getRememberedFolder: jest.fn(),
  setRememberedFolder: jest.fn(),
}));

describe("localImageOutsideRepoDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    (getRememberedFolder as jest.Mock).mockReset();
    (setRememberedFolder as jest.Mock).mockReset();
  });

  it("prefills folder using remembered preference and returns edit-in-place by default", async () => {
    (getRememberedFolder as jest.Mock).mockReturnValue("assets");

    const resultPromise = showLocalImageOutsideRepoDialog(
      "/outside/path/image.png",
    );

    const folderInput = document.querySelector(
      "#copy-image-folder-input",
    ) as HTMLInputElement;
    expect(folderInput.value).toBe("assets");

    // Default selection is edit-in-place; confirm to resolve
    primaryButton().click();

    await expect(resultPromise).resolves.toEqual({
      action: "edit-in-place",
    });
    expect(setRememberedFolder).not.toHaveBeenCalled();
  });

  it("stores folder preference when user selects copy-to-repo and remembers choice", async () => {
    (getRememberedFolder as jest.Mock).mockReturnValue(null);

    const resultPromise = showLocalImageOutsideRepoDialog(
      "/outside/path/image.png",
      "images",
    );

    const copyRadio = document.querySelector(
      'input[value="copy-to-repo"]',
    ) as HTMLInputElement;
    const rememberCheckbox = document.querySelector(
      "#remember-local-choice",
    ) as HTMLInputElement;
    const folderInput = document.querySelector(
      "#copy-image-folder-input",
    ) as HTMLInputElement;
    copyRadio.checked = true;
    copyRadio.dispatchEvent(new Event("change"));
    folderInput.value = "assets/img";
    rememberCheckbox.checked = true;

    primaryButton().click();

    await expect(resultPromise).resolves.toEqual({
      action: "copy-to-repo",
      targetFolder: "assets/img",
    });
    expect(setRememberedFolder).toHaveBeenCalledWith("assets/img");
  });
});

describe("localImageOutsideRepoDialog cancel", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("hides the folder options until copy is chosen", () => {
    void showLocalImageOutsideRepoDialog("/outside/a.png");
    const folder = document.querySelector("#copy-image-folder-input")!;
    expect(folder.closest("div[hidden]")).not.toBeNull();
    const copyRadio = document.querySelector(
      'input[value="copy-to-repo"]',
    ) as HTMLInputElement;
    copyRadio.checked = true;
    copyRadio.dispatchEvent(new Event("change"));
    expect(folder.closest("div[hidden]")).toBeNull();
  });

  it("puts Cancel before the primary action and resolves cancel", async () => {
    const resultPromise = showLocalImageOutsideRepoDialog("/outside/a.png");
    expect(dialogTitle()).toBe("Insert image from outside the workspace");
    expectFlowFooter("Insert image");
    cancelButton().click();
    await expect(resultPromise).resolves.toEqual({ action: "cancel" });
  });

  it("resolves cancel on Escape and ignores backdrop clicks", async () => {
    let result: unknown = null;
    void showLocalImageOutsideRepoDialog("/outside/a.png").then((r) => {
      result = r;
    });
    await expectEscapeCancelsBackdropInert(() => result !== null);
    expect(result).toEqual({ action: "cancel" });
    expect(openDialog()).toBeNull();
    await tick();
  });
});
