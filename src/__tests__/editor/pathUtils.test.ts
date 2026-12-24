/**
 * Tests for pure helper functions in editor/utils/pathUtils.ts.
 */

import * as fs from "fs";

jest.mock("fs");

const mockExistsSync = fs.existsSync as jest.Mock;

import {
  ensureRelativePrefix,
  isValidRelativePath,
  isWithinWorkspace,
  formatFileLinkLabel,
  resolveImageAbsolutePath,
  normalizeLinkTargetPath,
  extractLinkFragment,
} from "../../editor/utils/pathUtils";

// ── ensureRelativePrefix ──────────────────────────────────────────────────────

describe("ensureRelativePrefix", () => {
  it("returns empty string unchanged", () => {
    expect(ensureRelativePrefix("")).toBe("");
  });

  it("returns path already starting with ./ unchanged", () => {
    expect(ensureRelativePrefix("./images/foo.png")).toBe("./images/foo.png");
  });

  it("returns path starting with ../ unchanged", () => {
    expect(ensureRelativePrefix("../assets/bar.png")).toBe("../assets/bar.png");
  });

  it("returns absolute path unchanged", () => {
    expect(ensureRelativePrefix("/absolute/path")).toBe("/absolute/path");
  });

  it("prepends ./ to a bare relative path", () => {
    expect(ensureRelativePrefix("images/foo.png")).toBe("./images/foo.png");
  });
});

// ── isValidRelativePath ───────────────────────────────────────────────────────

describe("isValidRelativePath", () => {
  it("returns true for a relative path", () => {
    expect(isValidRelativePath("images/photo.png")).toBe(true);
  });

  it("returns true for a parent-relative path", () => {
    expect(isValidRelativePath("../other/file.md")).toBe(true);
  });

  it("returns false for a Unix absolute path", () => {
    expect(isValidRelativePath("/usr/local/bin/node")).toBe(false);
  });

  it("returns false for a Windows absolute path", () => {
    expect(isValidRelativePath("C:\\Users\\user\\file.txt")).toBe(false);
  });
});

// ── isWithinWorkspace ─────────────────────────────────────────────────────────

describe("isWithinWorkspace", () => {
  it("returns true when source is inside the base", () => {
    expect(isWithinWorkspace("/workspace/notes/a.md", "/workspace")).toBe(true);
  });

  it("returns true when source equals base exactly", () => {
    expect(isWithinWorkspace("/workspace", "/workspace")).toBe(true);
  });

  it("returns false when source is outside the base", () => {
    expect(isWithinWorkspace("/other/notes/a.md", "/workspace")).toBe(false);
  });

  it("returns false for a path that starts with but is not inside the base", () => {
    // /workspace-extra should not match /workspace
    expect(isWithinWorkspace("/workspace-extra/a.md", "/workspace")).toBe(
      false,
    );
  });
});

// ── formatFileLinkLabel ───────────────────────────────────────────────────────

describe("formatFileLinkLabel", () => {
  it("formats a simple filename with extension", () => {
    expect(formatFileLinkLabel("my_doc.pdf")).toBe("My Doc (.pdf)");
  });

  it("returns 'Attachment' for an empty string", () => {
    expect(formatFileLinkLabel("")).toBe("Attachment");
  });

  it("formats a filename without extension", () => {
    expect(formatFileLinkLabel("readme")).toBe("Readme");
  });

  it("handles dashes and underscores as word separators", () => {
    expect(formatFileLinkLabel("my-project-plan.docx")).toBe(
      "My Project Plan (.docx)",
    );
  });

  it("capitalizes each word", () => {
    expect(formatFileLinkLabel("hello world.txt")).toBe("Hello World (.txt)");
  });
});

// ── normalizeLinkTargetPath ───────────────────────────────────────────────────

describe("normalizeLinkTargetPath", () => {
  it("returns a plain relative path unchanged", () => {
    expect(normalizeLinkTargetPath("README.md")).toBe("README.md");
  });

  it("strips a #fragment (section anchor) from the path", () => {
    expect(
      normalizeLinkTargetPath(
        "README.md#req-WGL0-Firco_Access_to_CNB_Users_001",
      ),
    ).toBe("README.md");
  });

  it("strips only the anchor, keeping the directory portion", () => {
    expect(normalizeLinkTargetPath("../docs/guide.md#install")).toBe(
      "../docs/guide.md",
    );
  });

  it("decodes %20 to a space", () => {
    expect(normalizeLinkTargetPath("My%20File.md")).toBe("My File.md");
  });

  it("decodes %20 and strips the fragment together", () => {
    expect(normalizeLinkTargetPath("My%20File.md#section-one")).toBe(
      "My File.md",
    );
  });

  it("splits the fragment BEFORE decoding so an encoded %23 in a filename survives", () => {
    // %23 is a literal '#' in the filename, not an anchor separator.
    expect(normalizeLinkTargetPath("weird%23name.md")).toBe("weird#name.md");
  });

  it("strips surrounding angle brackets", () => {
    expect(normalizeLinkTargetPath("<My File.md>")).toBe("My File.md");
  });

  it("strips a leading ./", () => {
    expect(normalizeLinkTargetPath("./notes/a.md")).toBe("notes/a.md");
  });

  it("falls back to the raw (fragment-stripped) path on a malformed % escape", () => {
    // A lone '%' is not a valid escape; decodeURIComponent would throw.
    expect(normalizeLinkTargetPath("100%.md#x")).toBe("100%.md");
  });

  it("returns empty string for an anchor-only href", () => {
    expect(normalizeLinkTargetPath("#heading")).toBe("");
  });
});

// ── extractLinkFragment ───────────────────────────────────────────────────────

describe("extractLinkFragment", () => {
  it("returns empty string when there is no fragment", () => {
    expect(extractLinkFragment("README.md")).toBe("");
  });

  it("returns the slug after the # (without the leading #)", () => {
    expect(
      extractLinkFragment("README.md#req-WGL0-Firco_Access_to_CNB_Users_001"),
    ).toBe("req-WGL0-Firco_Access_to_CNB_Users_001");
  });

  it("returns the fragment for a relative path with directories", () => {
    expect(extractLinkFragment("../docs/CHANGE-RECIPES.md#recipe-7-foo")).toBe(
      "recipe-7-foo",
    );
  });

  it("strips angle brackets before extracting the fragment", () => {
    expect(extractLinkFragment("<My File.md#section-one>")).toBe("section-one");
  });

  it("returns everything after the FIRST # for multi-# hrefs", () => {
    expect(extractLinkFragment("a.md#one#two")).toBe("one#two");
  });

  it("returns empty string for an empty href", () => {
    expect(extractLinkFragment("")).toBe("");
  });

  it("returns empty string for a trailing bare #", () => {
    expect(extractLinkFragment("a.md#")).toBe("");
  });
});

// ── resolveImageAbsolutePath ──────────────────────────────────────────────────

describe("resolveImageAbsolutePath", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns null when documentFsPath is empty", () => {
    expect(resolveImageAbsolutePath("", "image.png")).toBeNull();
  });

  it("returns null when rawPath is empty", () => {
    expect(resolveImageAbsolutePath("/doc/note.md", "")).toBeNull();
  });

  it("returns absolute path directly if it exists", () => {
    mockExistsSync.mockReturnValue(true);
    expect(resolveImageAbsolutePath("/doc/note.md", "/abs/image.png")).toBe(
      "/abs/image.png",
    );
  });

  it("returns null for absolute path that does not exist", () => {
    mockExistsSync.mockReturnValue(false);
    expect(
      resolveImageAbsolutePath("/doc/note.md", "/abs/missing.png"),
    ).toBeNull();
  });

  it("resolves relative path and returns it when it exists", () => {
    mockExistsSync.mockReturnValue(true);
    const result = resolveImageAbsolutePath("/doc/note.md", "images/photo.png");
    expect(result).toContain("images");
    expect(result).toContain("photo.png");
  });

  it("returns null for relative path that does not resolve to existing file", () => {
    mockExistsSync.mockReturnValue(false);
    expect(
      resolveImageAbsolutePath("/doc/note.md", "images/missing.png"),
    ).toBeNull();
  });
});
