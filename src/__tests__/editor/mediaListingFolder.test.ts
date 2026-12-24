/**
 * Spec 173 A5: media folder listed as "Attachments" per mediaPathBase.
 */
import * as vscode from "vscode";
import { resolveMediaListingFolder } from "../../editor/utils/pathUtils";

function doc(fsPath: string, scheme = "file") {
  return { uri: { fsPath, scheme } } as unknown as vscode.TextDocument;
}

const cfg =
  (values: Record<string, string>) =>
  <T>(key: string, def: T): T =>
    (values[key] as unknown as T) ?? def;

describe("resolveMediaListingFolder", () => {
  beforeEach(() => {
    (vscode.workspace.getWorkspaceFolder as jest.Mock).mockReturnValue({
      uri: { fsPath: "/ws" },
    });
  });

  it("defaults to relativeToDocument with the media subfolder", () => {
    expect(
      resolveMediaListingFolder(doc("/ws/docs/guide.md"), cfg({})),
    ).toEqual({ folder: "/ws/docs/media", shared: false });
  });

  it("sameNameFolder: <docDir>/<docBaseName>", () => {
    expect(
      resolveMediaListingFolder(
        doc("/ws/docs/guide.md"),
        cfg({ mediaPathBase: "sameNameFolder" }),
      ),
    ).toEqual({ folder: "/ws/docs/guide", shared: false });
  });

  it("relativeToDocument: <docDir>/<mediaPath>", () => {
    expect(
      resolveMediaListingFolder(
        doc("/ws/docs/guide.md"),
        cfg({ mediaPathBase: "relativeToDocument", mediaPath: "assets" }),
      ),
    ).toEqual({ folder: "/ws/docs/assets", shared: false });
  });

  it("workspaceFolder: <root>/<mediaPath>, shared", () => {
    expect(
      resolveMediaListingFolder(
        doc("/ws/docs/guide.md"),
        cfg({ mediaPathBase: "workspaceFolder" }),
      ),
    ).toEqual({ folder: "/ws/media", shared: true });
  });

  it("has none for a non-file document", () => {
    expect(
      resolveMediaListingFolder(doc("Untitled-1", "untitled"), cfg({})),
    ).toEqual({ folder: null, shared: false });
  });
});
