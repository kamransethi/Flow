/** @jest-environment jsdom */

import {
  isHugeImage,
  showHugeImageDialog,
} from "../../../webview/features/image/hugeImageDialog";
import {
  cancelButton,
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  primaryButton,
  tick,
} from "../../helpers/flowDialogContract";

// Mock URL helpers used by showHugeImageDialog
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeAll(() => {
  URL.createObjectURL = jest.fn(() => "blob://mock");
  URL.revokeObjectURL = jest.fn();
});

afterAll(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe("hugeImageDialog", () => {
  it("flags files over 2MB as huge", () => {
    const bigFile = new File([new Uint8Array(3 * 1024 * 1024)], "big.png", {
      type: "image/png",
    });
    const smallFile = new File([new Uint8Array(1000)], "small.png", {
      type: "image/png",
    });

    expect(isHugeImage(bigFile)).toBe(true);
    expect(isHugeImage(smallFile)).toBe(false);
  });

  const mockImage = (width: number, height: number): void => {
    class MockImage {
      width = width;
      height = height;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    }
    (global as typeof globalThis & { Image: typeof Image }).Image =
      MockImage as typeof Image;
  };
  const bigFile = (): File =>
    new File([new Uint8Array(3 * 1024 * 1024)], "big.png", {
      type: "image/png",
    });

  beforeEach(() => {
    document.body.innerHTML = "";
    mockImage(4000, 3000);
  });

  it("returns the suggested resize when the primary is chosen", async () => {
    const dialogPromise = showHugeImageDialog(bigFile());
    await tick();

    expect(primaryButton().textContent).toBe("Resize to suggested");
    primaryButton().click();

    await expect(dialogPromise).resolves.toEqual({
      action: "resize-suggested",
      customWidth: 1120, // 80% of 1400px max editor width
      customHeight: 840,
    });
    expect(openDialog()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob://mock");
  });

  it("returns use-original from the secondary action", async () => {
    const p = showHugeImageDialog(bigFile());
    await tick();
    const original = Array.from(
      document.querySelectorAll<HTMLButtonElement>(".ui-dialog-footer button"),
    ).find((b) => b.textContent === "Use original")!;
    original.click();
    await expect(p).resolves.toEqual({ action: "use-original" });
  });

  it("orders the footer Cancel, Use original, Resize to suggested; Cancel resolves null", async () => {
    const p = showHugeImageDialog(bigFile());
    await tick();
    expect(dialogTitle()).toBe("Resize large image");
    expectFlowFooter("Resize to suggested", { secondary: ["Use original"] });
    cancelButton().click();
    await expect(p).resolves.toBeNull();
  });

  it("Escape resolves null; backdrop click does nothing", async () => {
    let settled = false;
    void showHugeImageDialog(bigFile()).then(() => {
      settled = true;
    });
    await tick();
    await expectEscapeCancelsBackdropInert(() => settled);
  });
});
