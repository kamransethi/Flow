import {
  isVscodeExplorerDrag,
  extractExplorerDropPaths,
} from "../../webview/utils/explorerDrag";

function createMockDataTransfer(
  types: string[],
  data: Record<string, string> = {},
): DataTransfer {
  return {
    types,
    getData: (type: string) => data[type] || "",
  } as unknown as DataTransfer;
}

describe("isVscodeExplorerDrag", () => {
  it("returns true when the internal resourceurls type is present", () => {
    const dt = createMockDataTransfer(["resourceurls", "text/plain"]);
    expect(isVscodeExplorerDrag(dt)).toBe(true);
  });

  it("is case-insensitive about the type name", () => {
    const dt = createMockDataTransfer(["ResourceURLs"]);
    expect(isVscodeExplorerDrag(dt)).toBe(true);
  });

  it("returns false for an OS Finder/Windows Explorer drag (Files + uri-list only)", () => {
    const dt = createMockDataTransfer(["Files", "text/uri-list"]);
    expect(isVscodeExplorerDrag(dt)).toBe(false);
  });

  it("returns false for a plain-text drag", () => {
    const dt = createMockDataTransfer(["text/plain"]);
    expect(isVscodeExplorerDrag(dt)).toBe(false);
  });

  it("returns false for null/undefined DataTransfer", () => {
    expect(isVscodeExplorerDrag(null)).toBe(false);
    expect(isVscodeExplorerDrag(undefined)).toBe(false);
  });
});

describe("extractExplorerDropPaths", () => {
  it("parses a JSON array of file:// URIs from resourceurls", () => {
    const dt = createMockDataTransfer(["resourceurls"], {
      resourceurls: JSON.stringify(["file:///Users/test/docs/notes.md"]),
    });

    expect(extractExplorerDropPaths(dt)).toEqual([
      { sourcePath: "/Users/test/docs/notes.md", fileName: "notes.md" },
    ]);
  });

  it("falls back to newline-separated URIs if resourceurls isn't JSON", () => {
    const dt = createMockDataTransfer(["resourceurls"], {
      resourceurls: "file:///a/b.txt\nfile:///c/d.txt",
    });

    expect(extractExplorerDropPaths(dt)).toEqual([
      { sourcePath: "/a/b.txt", fileName: "b.txt" },
      { sourcePath: "/c/d.txt", fileName: "d.txt" },
    ]);
  });

  it("falls back to text/uri-list when resourceurls has no data", () => {
    const dt = createMockDataTransfer(["resourceurls", "text/uri-list"], {
      "text/uri-list": "file:///workspace/README.md",
    });

    expect(extractExplorerDropPaths(dt)).toEqual([
      { sourcePath: "/workspace/README.md", fileName: "README.md" },
    ]);
  });

  it("returns an empty array for a non-Explorer drag even if it carries uri-list", () => {
    const dt = createMockDataTransfer(["Files", "text/uri-list"], {
      "text/uri-list": "file:///Users/test/from-finder.pdf",
    });

    expect(extractExplorerDropPaths(dt)).toEqual([]);
  });

  it("ignores non-file:// entries", () => {
    const dt = createMockDataTransfer(["resourceurls"], {
      resourceurls: JSON.stringify(["https://example.com/not-a-file"]),
    });

    expect(extractExplorerDropPaths(dt)).toEqual([]);
  });
});
