import { extractPathFromDataTransfer } from "../../webview/features/fileLinkDrop";

function createMockDataTransfer(
  files: File[] = [],
  data: Record<string, string> = {},
  types: string[] = Object.keys(data),
): DataTransfer {
  return {
    files,
    types,
    getData: (type: string) => data[type] || "",
  } as unknown as DataTransfer;
}

describe("extractPathFromDataTransfer", () => {
  it("extracts a file URI from text/uri-list", () => {
    const dt = createMockDataTransfer([], {
      "text/uri-list": "file:///Users/test/docs/notes.pdf",
    });

    expect(extractPathFromDataTransfer(dt)).toEqual({
      sourcePath: "/Users/test/docs/notes.pdf",
      fileName: "notes.pdf",
    });
  });

  it("extracts an absolute filesystem path from text/plain", () => {
    const dt = createMockDataTransfer([], {
      "text/plain": "/Users/test/docs/notes.md",
    });

    expect(extractPathFromDataTransfer(dt)).toEqual({
      sourcePath: "/Users/test/docs/notes.md",
      fileName: "notes.md",
    });
  });

  it("returns null for internal editor drag text (mermaid content)", () => {
    const dt = createMockDataTransfer([], {
      "text/plain": "flowchart TD\nA[Start] --> B[End]",
    });

    expect(extractPathFromDataTransfer(dt)).toBeNull();
  });

  it("returns null for non-path plain text", () => {
    const dt = createMockDataTransfer([], {
      "text/plain": "just regular dragged text",
    });

    expect(extractPathFromDataTransfer(dt)).toBeNull();
  });

  it("extracts a path from VS Code Explorer resourceurls only", () => {
    const dt = createMockDataTransfer([], {
      resourceurls: JSON.stringify(["file:///Users/test/My%20Docs/spec.pdf"]),
    });

    expect(extractPathFromDataTransfer(dt)).toEqual({
      sourcePath: "/Users/test/My Docs/spec.pdf",
      fileName: "spec.pdf",
    });
  });

  it("extracts a path from the VS Code uri-list type", () => {
    const dt = createMockDataTransfer([], {
      "application/vnd.code.uri-list": "# comment\r\nfile:///a/b/c.txt",
    });

    expect(extractPathFromDataTransfer(dt)).toEqual({
      sourcePath: "/a/b/c.txt",
      fileName: "c.txt",
    });
  });

  it("accepts a Windows path with single backslashes", () => {
    const dt = createMockDataTransfer([], {
      "text/plain": "C:\\Users\\x\\a.pdf",
    });

    expect(extractPathFromDataTransfer(dt)).toEqual({
      sourcePath: "C:\\Users\\x\\a.pdf",
      fileName: "a.pdf",
    });
  });

  it("returns null for an unresolvable payload", () => {
    const dt = createMockDataTransfer([], { resourceurls: "not-json" });

    expect(extractPathFromDataTransfer(dt)).toBeNull();
  });

  it("ignores image paths", () => {
    const dt = createMockDataTransfer([], {
      resourceurls: JSON.stringify(["file:///a/pic.png"]),
    });

    expect(extractPathFromDataTransfer(dt)).toBeNull();
  });
});
