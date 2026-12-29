/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Editor feature that creates the Inspector (the right-hand panel that used to
 * be the navigation pane). It wires the panel and its tabs to the editor and
 * keeps the `tocPaneController` state name that `editor.ts` and the message
 * handler use.
 */

import { registerEditorFeature } from "../../core/featureRegistry";
import "./registerTabs";
import { selectLinkLabel } from "../../utils/selectLinkLabel";
import { createInspector } from "./inspectorShell";

export { createInspector };
export type { InspectorController } from "./inspectorShell";
export type {
  GitCommit,
  NavigationReferenceItem,
  TocPaneAnchor,
} from "./inspectorStore";

registerEditorFeature("tocPane", {
  onInit(editor, ctx) {
    const {
      mount,
      onNavigate,
      onGitHistoryRequest,
      onGitDiffRequest,
      onGitRestoreRequest,
      onWorkingDiffRequest,
    } = ctx.tocPaneOptions;
    const controller = createInspector(
      {
        mount,
        onNavigate,
        onSelectLink: (reference) => selectLinkLabel(editor, reference),
        onGitHistoryRequest,
        onGitDiffRequest,
        onGitRestoreRequest,
        onWorkingDiffRequest,
      },
      ctx.vscode,
    );
    ctx.setState({ ui: { tocPaneController: controller } });
    return () => controller.destroy();
  },
});
