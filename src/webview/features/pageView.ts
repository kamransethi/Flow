import type { Editor } from "@tiptap/core";
import { registerEditorFeature } from "../core/featureRegistry";
import {
  emitExtensionEvent,
  onExtensionEvent,
} from "../core/extensionEventBus";
import {
  PAGE_VIEW_FRONTMATTER_KEY,
  isPageViewYaml,
} from "../../shared/pageView";
import {
  computePageViewLayout,
  pageViewPluginKey,
  PageViewExtension,
} from "../core/pageViewPlugin";
import "./pageView.css";

export { computePageViewLayout, PageViewExtension };
export {
  estimatePageViewWeight,
  PAGE_VIEW_PAGE_BUDGET,
} from "../core/pageViewPlugin";
export type { PageViewLayout, PageViewNodeKind } from "../core/pageViewPlugin";

let activeEditor: Editor | null = null;
let pageViewEnabled = true;
let presentationActive = false;
let appliedActive = false;

function applyPageViewState(): void {
  const active = pageViewEnabled && !presentationActive;
  if (
    active === appliedActive &&
    document.body.classList.contains("page-view-active") === active
  )
    return;
  appliedActive = active;
  document.body.classList.toggle("page-view-active", active);
  if (!activeEditor) return;
  activeEditor.view.dispatch(
    activeEditor.state.tr.setMeta(pageViewPluginKey, { active }),
  );
}

function togglePageView(): void {
  if (pageViewEnabled) {
    // Default is on, so opting out must be explicit in the file.
    emitExtensionEvent("flowPropertyChange", {
      key: PAGE_VIEW_FRONTMATTER_KEY,
      value: false,
    });
  } else {
    // Back on = back to the default; remove the key so the file
    // returns to its original bytes.
    emitExtensionEvent("flowPropertyChange", {
      key: PAGE_VIEW_FRONTMATTER_KEY,
      remove: true,
    });
  }
}

onExtensionEvent("togglePageView", togglePageView);

onExtensionEvent("frontmatterChanged", ({ yaml }) => {
  pageViewEnabled = isPageViewYaml(yaml);
  applyPageViewState();
});

onExtensionEvent("presentationModeChanged", ({ active }) => {
  presentationActive = active;
  applyPageViewState();
});

registerEditorFeature("pageView", {
  onInit(editor) {
    activeEditor = editor;
    // Default on before any frontmatter arrives, so a document with
    // no frontmatter (e.g. README) opens paginated.
    pageViewEnabled = true;
    presentationActive = false;
    appliedActive = false;
    applyPageViewState();
    return () => {
      pageViewEnabled = true;
      appliedActive = false;
      document.body.classList.remove("page-view-active");
      activeEditor = null;
    };
  },
});
