/** Properties tab: front matter fields and the file's git history. */

import type { InspectorTabInstance } from "../../core/inspectorTabs";
import { renderFrontmatterFields } from "./frontmatterFields";
import { createInspectorGroup } from "./inspectorGroup";
import { mountHistoryView } from "./historyView";
import { currentInspectorStore } from "./inspectorStore";

export function mountPropertiesTab(
  container: HTMLElement,
): InspectorTabInstance {
  const store = currentInspectorStore();

  const root = document.createElement("div");
  root.className = "inspector-properties";
  const frontMatter = createInspectorGroup({
    id: "front-matter",
    title: "Front matter",
  });
  const history = createInspectorGroup({ id: "history", title: "History" });
  root.append(frontMatter.el, history.el);
  container.append(root);

  const renderFields = (): void =>
    renderFrontmatterFields(frontMatter.body, store.frontmatter);
  renderFields();
  const unsubscribeFields = store.subscribe("frontmatter", renderFields);
  const unsubscribeHistory = mountHistoryView(history.body, store);

  return {
    // The history is fetched the first time the tab is shown, not at startup.
    refresh: () => store.requestHistory(),
    dispose: () => {
      unsubscribeFields();
      unsubscribeHistory();
      root.remove();
    },
  };
}
