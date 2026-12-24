import { describe, expect, it } from "@jest/globals";
import { eventBus } from "../../../core/eventBus";

describe("graph refresh lifecycle events", () => {
  it("emits graph:reindexed and flow:active-document-changed via the main event bus", () => {
    const seen: string[] = [];
    const unsubIndex = eventBus.on("graph:reindexed", (e) => {
      seen.push(e.type);
    });
    const unsubActive = eventBus.on("flow:active-document-changed", (e) => {
      seen.push(e.type);
    });

    eventBus.emit({
      type: "graph:reindexed",
      workspacePath: "/ws-a",
      documentCount: 0,
      source: "kg-incremental",
    });
    eventBus.emit({
      type: "flow:active-document-changed",
      uri: "file:///ws-a/notes/a.md",
    });

    unsubIndex();
    unsubActive();
    expect(seen).toContain("graph:reindexed");
    expect(seen).toContain("flow:active-document-changed");
  });
});
