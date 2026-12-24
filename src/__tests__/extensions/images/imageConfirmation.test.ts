/**
 * Tests for Image Confirmation Dialog
 *
 * Tests the dialog that appears when users drop images, allowing them
 * to choose the target folder and remember their preference.
 *
 * Note: The main confirmImageDrop function creates DOM elements and returns
 * a Promise, which requires browser environment. These tests focus on the
 * pure utility functions and document expected behaviors.
 */

import {
  getRememberedFolder,
  setRememberedFolder,
  getDefaultImagePath,
  getSessionMediaPathBase,
  setSessionMediaPathBase,
  getSessionMediaPath,
  setSessionMediaPath,
  setConfiguredMediaSettings,
  sanitizeImageFilenameStem,
  computeDefaultImageName,
  findDuplicateImageNames,
} from "../../../webview/features/image/confirmation";

describe("imageConfirmation", () => {
  describe("folder memory utilities", () => {
    beforeEach(() => {
      // Reset remembered folder before each test
      setRememberedFolder(null);
    });

    it("should return null when no folder is remembered", () => {
      expect(getRememberedFolder()).toBeNull();
    });

    it("should store and retrieve remembered folder", () => {
      setRememberedFolder("assets/images");
      expect(getRememberedFolder()).toBe("assets/images");
    });

    it("should update remembered folder when set again", () => {
      setRememberedFolder("images");
      setRememberedFolder("docs/screenshots");
      expect(getRememberedFolder()).toBe("docs/screenshots");
    });

    it("should clear remembered folder when set to null", () => {
      setRememberedFolder("images");
      setRememberedFolder(null);
      expect(getRememberedFolder()).toBeNull();
    });

    it("should handle empty string as folder path", () => {
      setRememberedFolder("");
      expect(getRememberedFolder()).toBe("");
    });

    it("should handle folder paths with special characters", () => {
      const specialPath = "assets/my-images (2)/2024";
      setRememberedFolder(specialPath);
      expect(getRememberedFolder()).toBe(specialPath);
    });

    it("should handle folder paths with unicode characters", () => {
      const unicodePath = "assets/图片/screenshots";
      setRememberedFolder(unicodePath);
      expect(getRememberedFolder()).toBe(unicodePath);
    });

    it("should handle deeply nested folder paths", () => {
      const deepPath = "a/b/c/d/e/f/g/images";
      setRememberedFolder(deepPath);
      expect(getRememberedFolder()).toBe(deepPath);
    });
  });

  // Spec 105 (webview-architecture-consolidation) User Story 4:
  // getDefaultImagePath() used to read `window.imagePath` directly; it now
  // reads the mirror `webviewSettings.ts` populates via
  // `setConfiguredMediaSettings` (backed by `EditorState.settings.imagePath`).
  describe("getDefaultImagePath", () => {
    afterEach(() => {
      setConfiguredMediaSettings({});
    });

    it("should return imagePath from configured settings if set", () => {
      setConfiguredMediaSettings({ imagePath: "new-images" });
      expect(getDefaultImagePath()).toBe("new-images");
    });

    it("should fall back to images if imagePath is not configured", () => {
      setConfiguredMediaSettings({ imagePath: undefined });
      expect(getDefaultImagePath()).toBe("images");
    });

    it("should return empty string if imagePath is configured as empty string", () => {
      setConfiguredMediaSettings({ imagePath: "" });
      expect(getDefaultImagePath()).toBe("");
    });

    it("should return custom path from settings", () => {
      setConfiguredMediaSettings({ imagePath: "assets/img" });
      expect(getDefaultImagePath()).toBe("assets/img");
    });
  });

  describe("folder path validation (expected behaviors)", () => {
    // These document expected behaviors for the folder input

    it("should accept relative paths", () => {
      // Valid: "images", "assets/img", "docs/screenshots"
      const validPaths = [
        "images",
        "assets/img",
        "docs/screenshots",
        ".hidden",
      ];
      validPaths.forEach((path) => {
        setRememberedFolder(path);
        expect(getRememberedFolder()).toBe(path);
      });
    });

    it("should handle paths with leading/trailing slashes", () => {
      // The UI should trim these, but storage should accept them
      setRememberedFolder("/images/");
      expect(getRememberedFolder()).toBe("/images/");
    });

    it("should handle Windows-style paths", () => {
      // Even though we're VS Code extension, handle gracefully
      setRememberedFolder("assets\\images");
      expect(getRememberedFolder()).toBe("assets\\images");
    });
  });

  describe("session media config utilities", () => {
    beforeEach(() => {
      // Reset session config before each test
      setSessionMediaPathBase(null);
      setSessionMediaPath(null);
    });

    it("should return null for mediaPathBase when not set", () => {
      expect(getSessionMediaPathBase()).toBeNull();
    });

    it("should store and retrieve mediaPathBase", () => {
      setSessionMediaPathBase("relativeToDocument");
      expect(getSessionMediaPathBase()).toBe("relativeToDocument");
    });

    it("should support all mediaPathBase values", () => {
      const values = [
        "sameNameFolder",
        "relativeToDocument",
        "workspaceFolder",
      ];
      values.forEach((value) => {
        setSessionMediaPathBase(value);
        expect(getSessionMediaPathBase()).toBe(value);
      });
    });

    it("should return null for mediaPath when not set", () => {
      expect(getSessionMediaPath()).toBeNull();
    });

    it("should store and retrieve mediaPath", () => {
      setSessionMediaPath("assets/images");
      expect(getSessionMediaPath()).toBe("assets/images");
    });

    it("should clear session config when set to null", () => {
      setSessionMediaPathBase("workspaceFolder");
      setSessionMediaPath("media");
      setSessionMediaPathBase(null);
      setSessionMediaPath(null);
      expect(getSessionMediaPathBase()).toBeNull();
      expect(getSessionMediaPath()).toBeNull();
    });

    it("should handle both mediaPathBase and mediaPath together", () => {
      setSessionMediaPathBase("relativeToDocument");
      setSessionMediaPath("assets/media");
      expect(getSessionMediaPathBase()).toBe("relativeToDocument");
      expect(getSessionMediaPath()).toBe("assets/media");
    });
  });
  describe("sanitizeImageFilenameStem", () => {
    it("replaces disallowed characters with hyphens", () => {
      expect(sanitizeImageFilenameStem("my photo!")).toBe("my-photo");
    });

    it("collapses and trims hyphens", () => {
      expect(sanitizeImageFilenameStem("--a---b--")).toBe("a-b");
    });

    it("returns empty string for input that is only invalid characters", () => {
      expect(sanitizeImageFilenameStem("???")).toBe("");
    });

    it("caps length at 50 characters", () => {
      const long = "a".repeat(100);
      expect(sanitizeImageFilenameStem(long).length).toBe(50);
    });

    it("returns empty string for empty input", () => {
      expect(sanitizeImageFilenameStem("")).toBe("");
    });
  });

  describe("computeDefaultImageName", () => {
    it("matches the source filename's sanitized stem when not generic", () => {
      expect(
        computeDefaultImageName("architecture-diagram.png", "dropped"),
      ).toBe("architecture-diagram.png");
    });

    it("falls back to a source-prefixed timestamped name for generic stems", () => {
      const name = computeDefaultImageName("image.png", "pasted");
      expect(name).toMatch(/^pasted_\d{8}-\d{6}\.png$/);
    });

    it("falls back to a source-prefixed timestamped name for clipboard-style stems", () => {
      const name = computeDefaultImageName("clipboard-image.png", "pasted");
      expect(name).toMatch(/^pasted_\d{8}-\d{6}\.png$/);
    });

    it("defaults to png extension when the source has none", () => {
      expect(computeDefaultImageName("photo", "dropped")).toBe("photo.png");
    });
  });

  describe("findDuplicateImageNames", () => {
    it("flags no names when all are unique", () => {
      expect(findDuplicateImageNames(["a.png", "b.png", "c.png"])).toEqual(
        new Set(),
      );
    });

    it("flags both indices when two names are identical", () => {
      expect(findDuplicateImageNames(["a.png", "a.png"])).toEqual(
        new Set([0, 1]),
      );
    });

    it("flags duplicates that differ only by case", () => {
      expect(findDuplicateImageNames(["Photo.png", "photo.PNG"])).toEqual(
        new Set([0, 1]),
      );
    });

    it("flags duplicates that only differ by unsanitized characters in the stem", () => {
      expect(findDuplicateImageNames(["my photo.png", "my-photo.png"])).toEqual(
        new Set([0, 1]),
      );
    });

    it("does not flag a name that appears only once even if similar to another's extension", () => {
      expect(
        findDuplicateImageNames(["diagram.png", "diagram.jpg", "other.png"]),
      ).toEqual(new Set());
    });
  });
});

// Dialog UI behavior (title count, input focus, keyboard/mouse interactions,
// accessibility, and the full drop workflow) requires a real DOM and the
// DialogSystem mount lifecycle. These cases belong in Playwright:
// src/__tests__/playwright/
