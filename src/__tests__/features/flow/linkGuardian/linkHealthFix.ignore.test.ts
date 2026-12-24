/**
 * Fix-one is refused for a note on the Link Guardian ignore list (spec 155 FR-005).
 */
import { fixLinkIssue } from "../../../../features/flow/linkGuardian/linkHealthFix";
import type {
  LinkHealthDeps,
  LinkHealthStore,
} from "../../../../features/flow/linkGuardian/linkHealthStore";
import type { LinkIssue } from "../../../../core/graph/linkHealthModel";
import * as vscode from "vscode";

const issue: LinkIssue = {
  workspacePath: "/ws",
  file: "docs/site/a.md",
  line: 1,
  target: "./gone.md",
  text: "[x](./gone.md)",
  linkType: "markdown",
  kind: "broken",
  reason: "missing-file",
  candidates: [],
};

describe("fixLinkIssue — ignore list", () => {
  it("refuses an ignored source without searching or editing", async () => {
    const deps = {
      getDb: jest.fn(),
      findFilesNamed: jest.fn(),
    } as unknown as LinkHealthDeps;
    const applyEdit = jest.spyOn(vscode.workspace, "applyEdit");
    const result = await fixLinkIssue(
      issue,
      deps,
      { refresh: jest.fn() } as unknown as LinkHealthStore,
      () => true,
    );
    expect(result).toBe(false);
    expect(deps.getDb).not.toHaveBeenCalled();
    expect(applyEdit).not.toHaveBeenCalled();
  });
});
