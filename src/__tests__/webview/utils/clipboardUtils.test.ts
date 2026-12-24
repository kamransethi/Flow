/**
 * Tests for clipboardUtils.ts — copyToClipboard with modern API and execCommand fallback.
 */

import { copyToClipboard } from "../../../webview/utils/clipboardUtils";

describe("copyToClipboard", () => {
  const originalExecCommand = document.execCommand;

  afterEach(() => {
    document.execCommand = originalExecCommand;
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      writable: true,
      configurable: true,
    });
  });

  it("uses the Clipboard API when available and succeeds", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      writable: true,
      configurable: true,
    });

    const result = await copyToClipboard("hello");

    expect(writeText).toHaveBeenCalledWith("hello");
    expect(result).toBe(true);
  });

  it("falls back to execCommand when Clipboard API is not available", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      writable: true,
      configurable: true,
    });
    document.execCommand = jest.fn().mockReturnValue(true);

    const result = await copyToClipboard("fallback text");

    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(result).toBe(true);
  });

  it("falls back to execCommand when Clipboard API throws", async () => {
    const writeText = jest.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      writable: true,
      configurable: true,
    });
    document.execCommand = jest.fn().mockReturnValue(true);

    const result = await copyToClipboard("text");

    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(result).toBe(true);
  });

  it("returns false when execCommand also fails", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      writable: true,
      configurable: true,
    });
    document.execCommand = jest.fn().mockImplementation(() => {
      throw new Error("execCommand blocked");
    });

    const result = await copyToClipboard("text");

    expect(result).toBe(false);
  });
});
