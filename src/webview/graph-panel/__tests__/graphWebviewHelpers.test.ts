import { describe, expect, it } from "@jest/globals";
import type { GraphContractNode } from "../../../shared/messageTypes";
import {
  duplicateTitleLabels,
  extensionFromNode,
  missingNodeClickAction,
  nodeFolder,
  resolveNodeType,
} from "../graphWebviewHelpers";

describe("graphWebviewHelpers", () => {
  it("extracts file extensions from resolved nodes", () => {
    const node = {
      uri: "file:///workspace/data/config.json",
      title: "config",
    } as GraphContractNode;
    expect(extensionFromNode(node)).toBe(".json");
  });

  it("classifies image file extensions as image nodes", () => {
    const node = {
      kind: "resolved",
      title: "photo.jpg",
      uri: "file:///workspace/photo.jpg",
      nodeId: "1",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("image");
  });

  it("classifies non-markdown extensions as attachment nodes", () => {
    const node = {
      kind: "resolved",
      title: "archive.zip",
      uri: "file:///workspace/archive.zip",
      nodeId: "2",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("attachment");
  });

  it("classifies markdown file paths as note nodes", () => {
    const node = {
      kind: "resolved",
      title: "Note",
      uri: "file:///workspace/Note.md",
      nodeId: "3",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("note");
  });

  it("classifies unresolved nodes with no extension as placeholders", () => {
    const node = {
      kind: "unresolved",
      title: "Missing",
      nodeId: "4",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("placeholder");
  });

  it("classifies unresolved image paths as image nodes, not placeholders", () => {
    const node = {
      kind: "unresolved",
      title: "media/pasted_20260424-030252.png",
      nodeId: "6",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("image");
  });

  it("classifies unresolved attachment paths as attachment nodes, not placeholders", () => {
    const node = {
      kind: "unresolved",
      title: "data/report.csv",
      nodeId: "7",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("attachment");
  });

  it("classifies unresolved jpg paths as image nodes", () => {
    const node = {
      kind: "unresolved",
      title: "../business/UI_Mockup.jpg",
      nodeId: "8",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("image");
  });

  it("classifies tag titles as tags regardless of extension", () => {
    const node = {
      kind: "resolved",
      title: "#tag",
      uri: "file:///workspace/tag.md",
      nodeId: "5",
      isActive: false,
      workspacePath: "/workspace",
    } as GraphContractNode;
    expect(resolveNodeType(node)).toBe("tag");
  });
});

describe("missing notes (spec 130)", () => {
  const missing = (title: string): GraphContractNode => ({
    nodeId: `/ws::missing:file:${title}`,
    title,
    kind: "unresolved",
    isActive: false,
    workspacePath: "/ws",
    isMissing: true,
  });

  it("types every missing node as a placeholder, even a missing image", () => {
    expect(resolveNodeType(missing("old.png"))).toBe("placeholder");
    expect(resolveNodeType(missing("report.pdf"))).toBe("placeholder");
    expect(resolveNodeType(missing("q3-plan"))).toBe("placeholder");
  });

  it("jumps straight to a single occurrence (front matter opens line 1)", () => {
    expect(
      missingNodeClickAction("/ws", [
        { sourcePath: "a.md", lineNumber: 0, rawTarget: "q3-plan" },
      ]),
    ).toEqual({
      kind: "jump",
      target: { workspacePath: "/ws", path: "a.md", lineNumber: 1 },
    });
  });

  it("lists every occurrence when several notes link to it", () => {
    const action = missingNodeClickAction("/ws", [
      { sourcePath: "a.md", lineNumber: 4, rawTarget: "q3-plan" },
      { sourcePath: "docs/b.md", lineNumber: 7, rawTarget: "../q3-plan.md" },
    ]);
    expect(action).toEqual({
      kind: "list",
      items: [
        {
          label: "a.md:4",
          target: { workspacePath: "/ws", path: "a.md", lineNumber: 4 },
        },
        {
          label: "docs/b.md:7",
          target: { workspacePath: "/ws", path: "docs/b.md", lineNumber: 7 },
        },
      ],
    });
  });

  it("does nothing without occurrences", () => {
    expect(missingNodeClickAction("/ws", [])).toEqual({ kind: "none" });
  });
});

describe("duplicate title labels", () => {
  it("qualifies duplicate resolved titles with their folder or file name", () => {
    const nodes: GraphContractNode[] = [
      {
        nodeId: "/ws::docs/one.md",
        title: "Agreement",
        kind: "resolved",
        isActive: false,
        workspacePath: "/ws",
        relativePath: "docs/one.md",
      },
      {
        nodeId: "/ws::specs/two.md",
        title: "Agreement",
        kind: "resolved",
        isActive: false,
        workspacePath: "/ws",
        relativePath: "specs/two.md",
      },
      {
        nodeId: "/ws::root-a.md",
        title: "Notes",
        kind: "resolved",
        isActive: false,
        workspacePath: "/ws",
        relativePath: "root-a.md",
      },
      {
        nodeId: "/ws::root-b.md",
        title: "Notes",
        kind: "resolved",
        isActive: false,
        workspacePath: "/ws",
        relativePath: "root-b.md",
      },
      {
        nodeId: "/ws::unique.md",
        title: "Unique",
        kind: "resolved",
        isActive: false,
        workspacePath: "/ws",
        relativePath: "unique.md",
      },
    ];
    const labels = duplicateTitleLabels(nodes);
    expect(labels.get("/ws::docs/one.md")).toBe("Agreement — docs");
    expect(labels.get("/ws::specs/two.md")).toBe("Agreement — specs");
    expect(labels.get("/ws::root-a.md")).toBe("Notes — root-a.md");
    expect(labels.has("/ws::unique.md")).toBe(false);
  });

  it("derives a folder label from the node id when path is absent", () => {
    expect(nodeFolder({ nodeId: "/ws::docs/adr/a.md" })).toBe("docs/adr");
    expect(nodeFolder({ nodeId: "/ws::root.md" })).toBe("");
  });
});
