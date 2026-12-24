/** @jest-environment jsdom */
import { openDeleteImpactDialog } from "../../../webview/features/deleteImpactDialog";
import {
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  primaryButton,
} from "../../helpers/flowDialogContract";

const affected = [
  {
    sourcePath: "docs/a.md",
    lineNumber: 3,
    context: "[report](./report.pdf)",
  },
  {
    sourcePath: "docs/b.md",
    lineNumber: 7,
    context: "[see](./report.pdf)",
  },
];

describe("openDeleteImpactDialog", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("lists every affected file and calls onOpenAllInTabs with all their paths", () => {
    const onOpenAllInTabs = jest.fn();
    openDeleteImpactDialog("docs/report.pdf", affected, onOpenAllInTabs);

    expect(document.querySelectorAll("[data-affected-path]")).toHaveLength(2);
    primaryButton().click();

    expect(onOpenAllInTabs).toHaveBeenCalledWith(["docs/a.md", "docs/b.md"]);
  });

  it("follows the Flow dialog contract", async () => {
    const onOpenAllInTabs = jest.fn();
    openDeleteImpactDialog("docs/report.pdf", affected, onOpenAllInTabs);

    expect(dialogTitle()).toBe("Fix links to deleted file");
    expectFlowFooter("Open all in tabs", { cancel: "Dismiss" });
    await expectEscapeCancelsBackdropInert(() => openDialog() === null);
    expect(onOpenAllInTabs).not.toHaveBeenCalled();
  });
});
