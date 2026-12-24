/** Playwright harness for the production in-page editor meta row. */
import { formatLastUpdated } from "../../../webview/core/editorUtils";
import {
  ensureEditorPaper,
  renderEditorMetaBar,
} from "../../../webview/utils/editorMeta";
import { showCategoryDropdown } from "../../../webview/utils/categoryStyles";

const surface = document.querySelector(".editor-surface") as HTMLElement;
const editor = document.getElementById("editor") as HTMLElement;
const metaBar = document.createElement("div");
metaBar.className = "editor-meta-bar";
surface.insertBefore(metaBar, editor);

renderEditorMetaBar(metaBar, {
  frontmatter: { category: "Product", tags: ["Q4 release"] },
  words: 279,
  readingTime: "2 min read",
  updatedLabel: formatLastUpdated(Date.UTC(2026, 11, 18, 12)),
  onCategoryClick: (anchor) => {
    showCategoryDropdown(anchor, () => undefined);
  },
});

const properties = document.createElement("button");
properties.type = "button";
properties.className = "frontmatter-view-btn";
properties.textContent = "Properties";
metaBar.appendChild(properties);

ensureEditorPaper(editor, metaBar);
