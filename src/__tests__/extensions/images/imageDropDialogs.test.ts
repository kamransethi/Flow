/** @jest-environment jsdom */

import { confirmImageDrop } from "../../../webview/features/image/confirmation";
import { confirmFileDrop } from "../../../webview/features/image/fileDropConfirmation";
import { showImageRenameDialog } from "../../../webview/features/image/renameDialog";
import { MessageType } from "../../../shared/messageTypes";
import {
  cancelButton,
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  primaryButton,
  tick,
} from "../../helpers/flowDialogContract";

jest.mock("../../../webview/core/featureRegistry", () => ({
  registerSettingsListener: jest.fn(),
}));

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

beforeAll(() => {
  URL.createObjectURL = jest.fn(() => "blob://mock");
  URL.revokeObjectURL = jest.fn();
});

afterAll(() => {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

beforeEach(() => {
  document.body.innerHTML = "";
});

const png = (name: string): File =>
  new File([new Uint8Array(4)], name, { type: "image/png" });

const nameInputs = (): HTMLInputElement[] =>
  Array.from(
    document.querySelectorAll<HTMLInputElement>(
      ".image-rename-row input[type=text]",
    ),
  );

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("confirmImageDrop dialog", () => {
  it("has one primary, Cancel to its left, and a count-aware title", async () => {
    const p = confirmImageDrop([png("a.png"), png("b.png")], "dropped");
    expect(dialogTitle()).toBe("Save 2 images");
    expectFlowFooter("Save images");
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    cancelButton().click();
    await expect(p).resolves.toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob://mock");
  });

  it("returns the chosen names and path settings on submit", async () => {
    const p = confirmImageDrop([png("a.png")], "dropped");
    const [input] = nameInputs();
    type(input, "diagram.png");
    primaryButton().click();
    const result = await p;
    expect(result?.fileNames).toEqual(["diagram.png"]);
    expect(result?.mediaPath).toBe("media");
  });

  it("disables the primary with a reason and flags duplicates", async () => {
    const p = confirmImageDrop([png("a.png"), png("b.png")], "dropped");
    const [first, second] = nameInputs();
    type(first, "same.png");
    type(second, "same.png");
    expect(primaryButton().disabled).toBe(true);
    expect(document.querySelector(".ui-dialog-hint")?.textContent).toContain(
      "This name is already used in this batch.",
    );
    first.dispatchEvent(new Event("blur"));
    expect(document.querySelector(".ui-field-error")).not.toBeNull();

    type(second, "other.png");
    expect(primaryButton().disabled).toBe(false);
    cancelButton().click();
    await p;
  });

  it("Escape cancels and a backdrop click does nothing", async () => {
    let settled = false;
    void confirmImageDrop([png("a.png")], "dropped").then(() => {
      settled = true;
    });
    await expectEscapeCancelsBackdropInert(() => settled);
  });
});

describe("confirmFileDrop dialog", () => {
  const doc = (name: string): File =>
    new File([new Uint8Array(4)], name, { type: "application/pdf" });

  it("has one primary, Cancel to its left, and icon glyphs from the icon set", async () => {
    const p = confirmFileDrop([doc("report.pdf")]);
    expect(dialogTitle()).toBe("Save 1 file");
    expectFlowFooter("Save file");
    expect(
      document.querySelector(".file-item-icon .codicon-file-pdf"),
    ).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    cancelButton().click();
    await expect(p).resolves.toBeNull();
  });

  it("returns the media path choice on submit", async () => {
    const p = confirmFileDrop([doc("a.pdf"), doc("b.pdf")]);
    expect(primaryButton().textContent).toBe("Save files");
    primaryButton().click();
    const result = await p;
    expect(result?.rememberChoice).toBe(false);
    expect(result?.mediaPathBase).toBe("relativeToDocument");
  });

  it("Escape cancels and a backdrop click does nothing", async () => {
    let settled = false;
    void confirmFileDrop([doc("a.pdf")]).then(() => {
      settled = true;
    });
    await expectEscapeCancelsBackdropInert(() => settled);
  });
});

describe("showImageRenameDialog", () => {
  const makeImage = (): HTMLImageElement => {
    const img = document.createElement("img");
    img.setAttribute("data-markdown-src", "media/photo.png");
    return img;
  };
  const w = window as unknown as Record<string, unknown>;

  afterEach(() => {
    delete w.checkImageRename;
    delete w.getImageReferences;
  });

  it("has one Rename primary with Cancel to its left", async () => {
    showImageRenameDialog(makeImage(), { postMessage: jest.fn() });
    expect(dialogTitle()).toBe("Rename image");
    expectFlowFooter("Rename");
    cancelButton().click();
    await tick();
    expect(openDialog()).toBeNull();
  });

  it("posts the rename request with the sanitized name", async () => {
    const postMessage = jest.fn();
    showImageRenameDialog(makeImage(), { postMessage });
    const input = document.querySelector<HTMLInputElement>(".ui-dialog input")!;
    expect(input.value).toBe("photo");
    type(input, "new name!");
    primaryButton().click();
    await tick();
    await tick();
    expect(postMessage).toHaveBeenCalledWith({
      type: MessageType.RENAME_IMAGE,
      oldPath: "media/photo.png",
      newName: "new-name",
      updateAllReferences: true,
      allowOverwrite: false,
    });
    expect(openDialog()).toBeNull();
  });

  it("blocks a name with no usable characters and says why", () => {
    showImageRenameDialog(makeImage(), { postMessage: jest.fn() });
    const input = document.querySelector<HTMLInputElement>(".ui-dialog input")!;
    type(input, "!!!");
    expect(primaryButton().disabled).toBe(true);
    expect(document.querySelector(".ui-dialog-hint")?.textContent).toContain(
      "Use letters, numbers, hyphens or underscores.",
    );
  });

  it("confirms an overwrite with a destructive primary, Cancel focused", async () => {
    const postMessage = jest.fn();
    w.checkImageRename = jest.fn(async () => ({
      exists: true,
      newFilename: "taken.png",
    }));
    showImageRenameDialog(makeImage(), { postMessage });
    const input = document.querySelector<HTMLInputElement>(".ui-dialog input")!;
    type(input, "taken");
    primaryButton().click();
    await tick();
    await tick();

    const dialogs = document.querySelectorAll("dialog.ui-dialog");
    expect(dialogs).toHaveLength(2);
    const confirm = dialogs[1];
    const solid = confirm.querySelector<HTMLButtonElement>(
      ".ui-button-danger-solid",
    )!;
    expect(solid.textContent).toBe("Overwrite");
    expect(confirm.textContent).toContain("taken.png");
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(postMessage).not.toHaveBeenCalled();

    solid.click();
    confirm
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await tick();
    await tick();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.RENAME_IMAGE,
        newName: "taken",
        allowOverwrite: true,
      }),
    );
  });

  it("lists other files that reference the image", async () => {
    w.getImageReferences = jest.fn(async () => ({
      currentFileCount: 2,
      otherFiles: [{ fsPath: "docs/a.md", matches: [{ line: 4, text: "x" }] }],
    }));
    showImageRenameDialog(makeImage(), { postMessage: jest.fn() });
    await tick();
    await tick();
    const impact = document.querySelector("#rename-impact")!;
    expect(impact.textContent).toContain("Referenced in 1 other file");
    expect(impact.textContent).toContain("docs/a.md (line 5)");
    expect(impact.textContent).toContain("Also used 2 times in this file.");
  });

  it("Escape cancels and a backdrop click does nothing", async () => {
    showImageRenameDialog(makeImage(), { postMessage: jest.fn() });
    await expectEscapeCancelsBackdropInert(() => openDialog() === null);
  });
});
