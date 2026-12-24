/**
 * Agent Markdown syntax awareness (spec 120): Problems-panel diagnostics for
 * every workspace `.md` file plus the agent skill state and "Add skill"
 * command (spec 159: bundled skills from `dist/skills/`).
 *
 * Activation stays cheap: listeners and the status bar item are registered
 * synchronously; the workspace scan and skill-file reads run in the background.
 */

import * as path from "path";
import * as vscode from "vscode";
import { getBundledSkillsDir } from "../../services/bundledSkills";
import { iconIndexPath, loadIconCatalog } from "../../services/markdownSyntax";
import { MarkdownDiagnostics } from "./diagnostics";
import { MarkdownSkillStatusBar } from "./skillStatusBar";

export function activateAgentMarkdown(context: vscode.ExtensionContext): void {
  const packageJson: unknown = context.extension.packageJSON;
  const version =
    typeof packageJson === "object" &&
    packageJson !== null &&
    "version" in packageJson &&
    typeof packageJson.version === "string"
      ? packageJson.version
      : "0.0.0";

  // `dist/extension.js` ships beside the generated `dist/icons/index.json`.
  const indexPath = iconIndexPath(path.join(context.extensionPath, "dist"));
  const diagnostics = new MarkdownDiagnostics({
    loadIconCatalog: () => loadIconCatalog(indexPath),
  });
  const skillStatusBar = new MarkdownSkillStatusBar(
    version,
    getBundledSkillsDir(context.extensionPath),
  );
  context.subscriptions.push(diagnostics, skillStatusBar);

  diagnostics.start();
  void skillStatusBar.refresh();
}
