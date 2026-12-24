/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Link click handling for the markdown editor webview.
 * Delegates to linkPopover.ts which provides a unified popover for all link types.
 */

import {
  createHostLinkClickGuard,
  createLinkCaretFollower,
  createLinkClickHandler,
  createLinkHoverHandler,
  createTagHoverHandler,
  navigateToLink,
} from "./linkPopover";

export {
  createLinkClickHandler,
  createLinkHoverHandler,
  createTagHoverHandler,
  navigateToLink,
};

import { registerEditorFeature } from "../core/featureRegistry";

registerEditorFeature("linkHandling", {
  onInit(editor, ctx) {
    const handleLinkClick = createLinkClickHandler(() => editor, ctx.vscode);
    editor.view.dom.addEventListener("click", handleLinkClick);
    // Plain clicks stay with the editor; keep them from VS Code's link opener.
    const hostGuard = createHostLinkClickGuard(() => editor);
    document.addEventListener("click", hostGuard);
    const stopCaretFollower = createLinkCaretFollower(editor, ctx.vscode);

    const linkHover = createLinkHoverHandler(ctx.vscode);
    document.addEventListener("mouseover", linkHover.over);
    document.addEventListener("mouseout", linkHover.out);

    const tagHover = createTagHoverHandler(ctx.vscode);
    document.addEventListener("mouseover", tagHover.over);
    document.addEventListener("mouseout", tagHover.out);

    return () => {
      editor.view.dom.removeEventListener("click", handleLinkClick);
      document.removeEventListener("click", hostGuard);
      stopCaretFollower();
      document.removeEventListener("mouseover", linkHover.over);
      document.removeEventListener("mouseout", linkHover.out);
      document.removeEventListener("mouseover", tagHover.over);
      document.removeEventListener("mouseout", tagHover.out);
    };
  },
});
