import {
  buildPipelineModel,
  type HomeDocInput,
} from "../../../features/home/homePipelineModel";
import { createActionRegistry } from "../../../features/home/homeRows";
import {
  filterPipelineDocs,
  hashStatusTone,
  pipelineEmptyText,
  statusTone,
} from "../../../shared/statusPipeline";

function doc(over: Partial<HomeDocInput> = {}): HomeDocInput {
  return {
    path: "a.md",
    title: "A",
    status: "In progress",
    owner: "Alex",
    mtimeMs: 10,
    hasFrontmatter: true,
    ...over,
  };
}

function build(docs: HomeDocInput[]) {
  const registry = createActionRegistry();
  const pipeline = buildPipelineModel(
    { workspacePath: "/ws", docs, openSheetActionId: "openSheets" },
    registry,
  );
  return { pipeline, registry };
}

describe("status tones", () => {
  it("maps known statuses to semantic tones and hashes unknown values deterministically", () => {
    expect(statusTone("Done")).toBe("success");
    expect(statusTone("in progress")).toBe("info");
    expect(statusTone("Blocked")).toBe("danger");
    expect(statusTone("Not started")).toBe("neutral");
    expect(statusTone(null)).toBe("neutral");
    expect(hashStatusTone("Custom Stage")).toBe(hashStatusTone("custom stage"));
    expect([
      "neutral",
      "info",
      "accent",
      "success",
      "warning",
      "danger",
    ]).toContain(hashStatusTone("Custom Stage"));
    expect(statusTone("Custom Stage")).toBe(hashStatusTone("Custom Stage"));
  });
});

describe("buildPipelineModel", () => {
  it("discovers fixed status values, counts case-insensitively and keeps known order then alpha", () => {
    const { pipeline } = build([
      doc({ path: "z.md", title: "Z", status: "Zeta" }),
      doc({ path: "d.md", title: "D", status: "done" }),
      doc({ path: "a.md", title: "A", status: "In progress" }),
      doc({ path: "b.md", title: "B", status: "Done" }),
      doc({ path: "c.md", title: "C", status: null }),
      doc({
        path: "e.md",
        title: "E",
        status: null,
        hasFrontmatter: false,
      }),
    ]);
    expect(pipeline.property).toBe("status");
    expect(pipeline.totalDocs).toBe(6);
    expect(pipeline.missingCount).toBe(2);
    expect(pipeline.statuses.map((s) => [s.value, s.count])).toEqual([
      ["In progress", 1],
      ["Done", 2],
      ["Zeta", 1],
    ]);
    expect(pipeline.statuses[0]?.tone).toBe("info");
    expect(pipeline.statuses[1]?.tone).toBe("success");
    expect(pipeline.statuses[2]?.tone).toBe(hashStatusTone("Zeta"));
    expect(pipeline.docs.map((d) => d.title)).toEqual([
      "A",
      "B",
      "C",
      "D",
      "E",
      "Z",
    ]);
    expect(pipeline.docs[2]?.status).toBeNull();
    expect(pipeline.docs[4]?.hasFrontmatter).toBe(false);
    expect(pipeline.docs[0]?.openActionId).toBe("open:/ws:a.md");
    expect(pipeline.emptyKind).toBeUndefined();
  });

  it("includes known status options plus discovered values without duplicates", () => {
    const { pipeline } = build([
      doc({ path: "a.md", status: "Blocked" }),
      doc({ path: "b.md", status: "Waiting on Sam" }),
    ]);
    expect(pipeline.statusOptions).toEqual(
      expect.arrayContaining([
        "Not started",
        "In progress",
        "Blocked",
        "Done",
        "Waiting on Sam",
      ]),
    );
    expect(
      pipeline.statusOptions.filter((o) => o.toLowerCase() === "blocked"),
    ).toHaveLength(1);
  });

  it("sets zero/partial frontmatter empty states", () => {
    expect(build([]).pipeline.emptyKind).toBe("noDocs");
    expect(
      build([doc({ status: null, hasFrontmatter: false })]).pipeline.emptyKind,
    ).toBe("noFrontmatter");
    expect(
      build([
        doc({ path: "a.md", status: null, hasFrontmatter: true }),
        doc({ path: "b.md", status: null, hasFrontmatter: false }),
      ]).pipeline.emptyKind,
    ).toBe("noStatus");
    expect(build([doc({ status: "In progress" })]).pipeline.emptyKind).toBe(
      undefined,
    );
  });
});

describe("filterPipelineDocs", () => {
  it("caps at 8, filters by status case-insensitively and by missing status", () => {
    const docs = Array.from({ length: 12 }, (_, i) =>
      doc({
        path: `n${i}.md`,
        title: `N${i}`,
        status: i % 2 === 0 ? "Done" : null,
      }),
    );
    const { pipeline } = build(docs);
    expect(filterPipelineDocs(pipeline.docs, "all")).toHaveLength(8);
    expect(filterPipelineDocs(pipeline.docs, "done")).toHaveLength(6);
    expect(filterPipelineDocs(pipeline.docs, "__missing__")).toHaveLength(6);
  });
});

describe("pipelineEmptyText", () => {
  it("returns calm guidance for the empty kinds", () => {
    expect(pipelineEmptyText("noDocs")).toBe("No docs yet.");
    expect(pipelineEmptyText("noFrontmatter")).toContain("No frontmatter yet");
    expect(pipelineEmptyText("noStatus")).toContain("No status values yet");
    expect(pipelineEmptyText(undefined)).toBe("");
  });
});
