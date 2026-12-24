import {
  createActionRegistry,
  toHomeRow,
} from "../../../features/home/homeRows";
import type { HomeNode } from "../../../features/home/homeTree";

const node: HomeNode = {
  id: "graph.open",
  label: "Open graph",
  icon: "type-hierarchy",
  iconColor: "charts.green",
  command: { command: "x.open", title: "Open", arguments: [1, "a"] },
  children: [{ id: "child", label: "Child" }],
};

describe("toHomeRow", () => {
  it("registers a node's command and links the row to it", () => {
    const registry = createActionRegistry();
    const row = toHomeRow(node, registry, "graph");
    expect(row.actionId).toBeDefined();
    expect(registry.get(row.actionId as string)).toEqual({
      command: "x.open",
      args: [1, "a"],
    });
    expect(row.tone).toBe("ok");
    expect(row.icon).toBe("type-hierarchy");
  });

  it("gives a node without a command no action id", () => {
    const row = toHomeRow({ id: "n", label: "N" }, createActionRegistry(), "p");
    expect(row.actionId).toBeUndefined();
    expect(row.tone).toBeUndefined();
  });

  it("builds the same ids twice", () => {
    const a = createActionRegistry();
    const b = createActionRegistry();
    expect(toHomeRow(node, a, "graph")).toEqual(toHomeRow(node, b, "graph"));
    expect(a.entries().map(([id]) => id)).toEqual(
      b.entries().map(([id]) => id),
    );
  });

  it("converts children", () => {
    const row = toHomeRow(node, createActionRegistry(), "graph");
    expect(row.children).toEqual([{ id: "graph:child", label: "Child" }]);
  });
});
