import * as fs from "fs";
import * as path from "path";
import { getCommandMeta } from "../../../shared/editorCommandMeta";
import { iconModel } from "../../../webview/core/uiButtonModel";

const webviewDir = path.join(__dirname, "../../../webview");
const read = (rel: string) =>
  fs.readFileSync(path.join(webviewDir, rel), "utf8");

describe("toolbar icon mappings", () => {
  it.each([
    ["mermaid.flowchart", "type-hierarchy"],
    ["codeBlock.mermaid", "type-hierarchy"],
    ["export.git", "git-commit"],
  ])("%s uses the %s icon from the registry", (id, icon) => {
    expect(getCommandMeta(id)?.icon).toBe(icon);
    const model = iconModel(icon, 16);
    if (model.kind === "svg") expect(model.body).toBeTruthy();
    else expect(model.className).toContain(icon);
  });

  it("renders a single slide counter in presentation mode", () => {
    expect(read("features/presentation.ts")).not.toContain(
      "presentation-pagination-badge",
    );
  });
});
