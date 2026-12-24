/** Local graph tab: this note and its 1 or 2 hop neighbours (spec 143). */

import { MessageType } from "../../../shared/messageTypes";
import type { InspectorTabInstance } from "../../core/inspectorTabs";
import { onHostMessage } from "../../core/hostMessageRouter";
import { createEmptyState } from "../../core/uiDomFields";
import { createSegmentedControl } from "../../core/uiDomControls";
import { mountLocalGraphView } from "../../graph-panel/localGraphView";
import { currentInspectorStore } from "./inspectorStore";

type Hops = 1 | 2;

/** `ws::docs/a.md` -> `docs/a.md`: the path the host opens. */
function notePathOf(nodeId: string): string {
  const sep = nodeId.lastIndexOf("::");
  return sep === -1 ? nodeId : nodeId.slice(sep + 2);
}

export function mountLocalGraphTab(
  container: HTMLElement,
): InspectorTabInstance {
  const store = currentInspectorStore();
  let hops: Hops = 1;

  const root = document.createElement("div");
  root.className = "inspector-local-graph";

  const toolbar = document.createElement("div");
  toolbar.className = "inspector-toolbar";
  const toolbarLabel = document.createElement("span");
  toolbarLabel.className = "inspector-toolbar-label";
  toolbarLabel.textContent = "Notes around this note";
  const depth = createSegmentedControl({
    label: "Local graph depth",
    size: "sm",
    value: String(hops),
    options: [
      { value: "1", label: "1 hop" },
      { value: "2", label: "2 hops" },
    ],
    onChange: (value) => {
      hops = value === "2" ? 2 : 1;
      render();
    },
  });
  toolbar.append(toolbarLabel, depth);

  const body = document.createElement("div");
  body.className = "inspector-local-graph-body";
  const empty = createEmptyState({
    icon: "type-hierarchy",
    title: "No links around this note",
    description: "Notes it links to, and notes that link to it, appear here.",
  });
  empty.hidden = true;
  const canvasHost = document.createElement("div");
  canvasHost.className = "inspector-local-graph-canvas-host";
  body.append(canvasHost, empty);
  root.append(toolbar, body);
  container.append(root);

  const view = mountLocalGraphView(canvasHost, {
    onNodeClick: (nodeId) => store.openNote(notePathOf(nodeId)),
  });

  function render(): void {
    const data = store.localGraph;
    if (!data) {
      empty.hidden = true;
      return;
    }
    view.render(data, hops);
    // A note with no links is just itself: an empty state, not a lone dot.
    const lonely = view.nodeCount() <= 1;
    empty.hidden = !lonely;
    canvasHost.hidden = lonely;
  }

  const stopListening = onHostMessage(MessageType.LOCAL_GRAPH_RESULT, (m) => {
    store.setLocalGraph({
      currentNodeId: m.currentNodeId,
      nodes: m.nodes,
      edges: m.edges,
    });
  });
  const unsubscribe = store.subscribe("localGraph", render);
  // The note's links changed (or the tab opened on another note): ask again.
  const unsubscribeLinks = store.subscribe("references", () =>
    store.requestLocalGraph(),
  );
  store.requestLocalGraph();
  render();

  return {
    refresh: () => store.requestLocalGraph(),
    dispose: () => {
      stopListening();
      unsubscribe();
      unsubscribeLinks();
      view.dispose();
      root.remove();
    },
  };
}
