/**
 * Image Insert Dialog — Unit Tests
 *
 * Only the pure file-validation logic is unit-testable here.
 * showImageInsertDialog builds DOM dynamically and relies on the browser
 * File System Access API; all dialog / drop-zone / insert-workflow behavior
 * belongs in Playwright (src/__tests__/playwright/).
 */

import { isImageFile } from "../../../webview/features/image/dragDrop";

function createMockFile(name: string, type: string, _size = 1000): File {
  const blob = new Blob(["test content"], { type });
  return new File([blob], name, { type });
}

describe("imageInsertDialog — file validation", () => {
  it("accepts supported image mime types", () => {
    expect(isImageFile(createMockFile("test.png", "image/png"))).toBe(true);
    expect(isImageFile(createMockFile("test.jpg", "image/jpeg"))).toBe(true);
    expect(isImageFile(createMockFile("test.gif", "image/gif"))).toBe(true);
    expect(isImageFile(createMockFile("test.webp", "image/webp"))).toBe(true);
    expect(isImageFile(createMockFile("test.svg", "image/svg+xml"))).toBe(true);
  });

  it("rejects non-image mime types", () => {
    expect(isImageFile(createMockFile("test.pdf", "application/pdf"))).toBe(
      false,
    );
    expect(isImageFile(createMockFile("test.txt", "text/plain"))).toBe(false);
    expect(isImageFile(createMockFile("test.zip", "application/zip"))).toBe(
      false,
    );
  });

  it("rejects files whose mime type contradicts their extension", () => {
    expect(isImageFile(createMockFile("photo.png", "text/plain"))).toBe(false);
  });
});
