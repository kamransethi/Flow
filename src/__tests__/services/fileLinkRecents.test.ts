/**
 * Spec 173 A3: file link recents in workspaceState: MRU, dedupe, cap 50,
 * invalid paths dropped.
 */
import type * as vscode from "vscode";
import {
  FILE_LINK_RECENTS_STATE_KEY,
  getFileLinkRecents,
  recordFileLinkRecent,
} from "../../services/fileLinkRecents";
import {
  FILE_LINK_RECENTS_LIMIT,
  addFileLinkRecent,
  isValidRecentPath,
  sanitizeFileLinkRecents,
} from "../../shared/fileLinkRecents";

function makeContext(initial?: unknown) {
  const store = new Map<string, unknown>();
  if (initial !== undefined) store.set(FILE_LINK_RECENTS_STATE_KEY, initial);
  const context = {
    workspaceState: {
      get: jest.fn((key: string) => store.get(key)),
      update: jest.fn((key: string, value: unknown) => {
        store.set(key, value);
        return Promise.resolve();
      }),
    },
  } as unknown as vscode.ExtensionContext;
  return { context, store };
}

describe("shared file link recents rules", () => {
  it("accepts relative and second-root paths, rejects the rest", () => {
    expect(isValidRecentPath("docs/a.md")).toBe(true);
    expect(isValidRecentPath("//other/a.md")).toBe(true);
    for (const bad of ["", "/abs/a.md", "../a.md", "a/../b.md", "C:/a.md", 5]) {
      expect(isValidRecentPath(bad)).toBe(false);
    }
  });

  it("sanitizes: drops invalid, dedupes, caps", () => {
    expect(sanitizeFileLinkRecents("nope")).toEqual([]);
    expect(
      sanitizeFileLinkRecents(["a.md", "a.md", 3, "../x", "b.md"]),
    ).toEqual(["a.md", "b.md"]);
    const many = Array.from({ length: 80 }, (_, i) => `f${i}.md`);
    expect(sanitizeFileLinkRecents(many)).toHaveLength(FILE_LINK_RECENTS_LIMIT);
  });

  it("moves a repeated path to the front and caps the list", () => {
    expect(addFileLinkRecent(["a.md", "b.md"], "b.md")).toEqual([
      "b.md",
      "a.md",
    ]);
    expect(addFileLinkRecent(["a.md"], "../bad")).toEqual(["a.md"]);
    const full = Array.from({ length: 50 }, (_, i) => `f${i}.md`);
    const next = addFileLinkRecent(full, "new.md");
    expect(next).toHaveLength(50);
    expect(next[0]).toBe("new.md");
    expect(next).not.toContain("f49.md");
  });
});

describe("fileLinkRecents service", () => {
  it("reads sanitized recents", () => {
    const { context } = makeContext(["a.md", 7, "a.md"]);
    expect(getFileLinkRecents(context)).toEqual(["a.md"]);
  });

  it("records a pick newest first and persists it", async () => {
    const { context, store } = makeContext(["a.md"]);
    expect(await recordFileLinkRecent(context, "b.md")).toEqual([
      "b.md",
      "a.md",
    ]);
    expect(store.get(FILE_LINK_RECENTS_STATE_KEY)).toEqual(["b.md", "a.md"]);
  });

  it("does not rewrite an unchanged list or store an invalid path", async () => {
    const { context } = makeContext(["a.md"]);
    await recordFileLinkRecent(context, "a.md");
    await recordFileLinkRecent(context, "../evil");
    await recordFileLinkRecent(context, 42);
    expect(context.workspaceState.update).not.toHaveBeenCalled();
  });
});
