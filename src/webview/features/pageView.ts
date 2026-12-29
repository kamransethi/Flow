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
export type { PageViewLayout, PageViewNodeKind } from "../core/pageViewPlugin";

let activeEditor: Editor | null = null;
let pageViewEnabled = false;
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

export function isPageViewActive(): boolean {
  return pageViewEnabled;
}

function togglePageView(): void {
  if (pageViewEnabled) {
    emitExtensionEvent("flowPropertyChange", {
      key: PAGE_VIEW_FRONTMATTER_KEY,
      remove: true,
    });
  } else {
    emitExtensionEvent("flowPropertyChange", {
      key: PAGE_VIEW_FRONTMATTER_KEY,
      value: true,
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
    pageViewEnabled = false;
    presentationActive = false;
    appliedActive = false;
    applyPageViewState();
    return () => {
      pageViewEnabled = false;
      appliedActive = false;
      document.body.classList.remove("page-view-active");
      activeEditor = null;
    };
  },
});
