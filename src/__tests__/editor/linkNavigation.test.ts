/** Opening linked files with Flow's file editors (spec 275). */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { openFileLinkTarget } from "../../editor/utils/linkNavigation";

describe("openFileLinkTarget Flow file editors (spec 275)", () => {
  let dir: string;
  let notePath: string;

  beforeEach(() => {
    jest.clearAllMocks();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-link-open-"));
    notePath = path.join(dir, "note.md");
    fs.writeFileSync(notePath, "# Note");
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ["diagram.bpmn", "flow.bpmn"],
    ["sketch.excalidraw", "flow.drawing"],
    ["sheet.xlsx", "flow.spreadsheet"],
    ["plan.ofk", "flow.diagram"],
    ["chart.mmd", "flow.diagram"],
    ["board.openflow.json", "flow.openflowCanvas"],
  ])("opens %s in %s in the active column", async (name, viewType) => {
    fs.writeFileSync(path.join(dir, name), "x");
    const doc = {
      uri: vscode.Uri.file(notePath),
      getText: () => "# Note",
      fileName: notePath,
    };
    await openFileLinkTarget(`./${name}`, doc);
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.objectContaining({ fsPath: path.join(dir, name) }),
      viewType,
      { viewColumn: vscode.ViewColumn.Active, preview: false },
    );
    expect(vscode.window.showTextDocument).not.toHaveBeenCalled();
  });

  it("opens .drawio.svg through the external app handler, not the image viewer", async () => {
    fs.writeFileSync(path.join(dir, "arch.drawio.svg"), "<svg/>");
    const doc = {
      uri: vscode.Uri.file(notePath),
      getText: () => "# Note",
      fileName: notePath,
    };
    await openFileLinkTarget("./arch.drawio.svg", doc);
    expect(vscode.commands.executeCommand).toHaveBeenCalledWith(
      "vscode.openWith",
      expect.objectContaining({ fsPath: path.join(dir, "arch.drawio.svg") }),
      "hediet.vscode-drawio",
      vscode.ViewColumn.Active,
    );
    expect(vscode.commands.executeCommand).not.toHaveBeenCalledWith(
      "vscode.open",
      expect.anything(),
    );
  });
});
