/** @jest-environment node */
/**
 * harness/checks/lint-specs.js: spec status lines use the allowed set
 * (harness/docs/WORKFLOW.md § Spec lifecycle), workflows are declared, durable
 * artifacts stay in specs/, and spec-kit FR/AC/task traceability holds.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const SCRIPT = path.resolve(__dirname, "../checks/lint-specs.js");
const { createSpec } = createRequire(__filename)(
  path.resolve(__dirname, "../lib/specs.js"),
) as {
  createSpec(
    root: string,
    opts: { name: string; today?: string },
  ): { dir: string; spec: string };
};

const { checkStatus, readStatus, readWorkflow, readCreated, lintSpecs } =
  createRequire(__filename)(SCRIPT) as {
    checkStatus(status: string | null): string | null;
    readStatus(text: string): string | null;
    readWorkflow(text: string): string | null;
    readCreated(text: string): string | null;
    lintSpecs(root: string): {
      checked: number;
      problems: string[];
      advisories: string[];
    };
  };

describe("readStatus", () => {
  it("reads both bold styles", () => {
    expect(readStatus("**Status**: Draft\n")).toBe("Draft");
    expect(readStatus("**Status:** In progress\n")).toBe("In progress");
    expect(readStatus("# Title\n")).toBeNull();
  });
  it("reads the Created date used to grandfather existing specs", () => {
    expect(readCreated("**Created**: 2026-12-29\n")).toBe("2026-12-29");
    expect(readCreated("**Created:** 2026-12-30 extra\n")).toBe("2026-12-30");
    expect(readCreated("**Status**: Draft\n")).toBeNull();
  });
});

describe("checkStatus", () => {
  it.each([
    "Draft",
    "In progress",
    "In validation (awaiting a run on a Windows laptop)",
    "Implemented (2026-10-30)",
    "Implemented (2026-10-30), committed in `c4f4025d`.",
    "Superseded by spec 130",
  ])("accepts %s", (status) => {
    expect(checkStatus(status)).toBeNull();
  });

  it.each([
    ["In Progress", "not one of"],
    ["Done", "not one of"],
    ["Implemented", "needs its date"],
    ["Implemented (2026-10-30), not yet committed", "uncommitted"],
    ["Implemented (2026-10-30). Open items: FR-1", "open items"],
  ])("rejects %s", (status, message) => {
    expect(checkStatus(status)).toContain(message);
  });

  it("rejects a spec with no status line", () => {
    expect(checkStatus(null)).toContain("no **Status**");
  });
});

describe("lintSpecs", () => {
  let root: string;
  const write = (rel: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    const body =
      /^specs\/[^/]+\/spec\.md$/.test(rel) && !/^\*\*Created/.test(text)
        ? `**Created**: 2026-12-20\n${text}`
        : text;
    fs.writeFileSync(path.join(root, rel), body);
  };
  const writeSpecKit = (dir: string, understanding?: string): void => {
    write(
      `${dir}/spec.md`,
      [
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "",
        ...(understanding === undefined
          ? []
          : ["## Understanding", "", understanding, ""]),
        "## Requirements",
        "- **FR-001**: One thing.",
        "",
        "## Acceptance criteria",
        "- **AC-001** (FR-001): Checked by a test.",
        "",
      ].join("\n"),
    );
    write(`${dir}/plan.md`, "# Plan\n");
    write(`${dir}/checklist.md`, "# Checklist\n");
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001, AC-001)\n");
  };
  const writeBaseline = (content: unknown): void => {
    write(
      "harness/checks/baselines/spec-understanding-baseline.json",
      typeof content === "string" ? content : JSON.stringify(content),
    );
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "lint-specs-"));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("reads a Workflow marker", () => {
    expect(readWorkflow("**Workflow**: spec-kit\n")).toBe("spec-kit");
    expect(readWorkflow("**Workflow:** record\n")).toBe("record");
    expect(readWorkflow("# Title\n")).toBeNull();
  });

  it("checks every numbered spec.md and skips folders without one", () => {
    write(
      "specs/001-good/spec.md",
      "**Status**: Draft\n**Workflow**: record\n",
    );
    write(
      "specs/002-bad/spec.md",
      "**Status**: Shipped\n**Workflow**: record\n",
    );
    write("specs/003-review/notes.md", "notes only\n");
    const { checked, problems } = lintSpecs(root);
    expect(checked).toBe(2);
    expect(problems).toEqual([
      expect.stringContaining("specs/002-bad/spec.md"),
    ]);
  });

  it("requires a known Workflow marker", () => {
    write("specs/001-missing/spec.md", "**Status**: Draft\n");
    write(
      "specs/002-unknown/spec.md",
      "**Status**: Draft\n**Workflow**: adhoc\n",
    );
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("has no **Workflow** line");
    expect(problems).toContain('**Workflow** "adhoc" is not one of');
  });

  it("rejects tmp/ references (including ./ and ../) and mockup paths outside specs or missing", () => {
    write(
      "specs/001-bad/spec.md",
      "**Mockup**: `tmp/x/mockup.html`\n**Status**: Draft\n**Workflow**: record\n\nnotes use ./tmp/log and ../tmp/out and tmp\\win\n",
    );
    write(
      "specs/002-missing/spec.md",
      "**Mockup**: `specs/002-missing/mockup.html`\n**Status**: Draft\n**Workflow**: record\n",
    );
    write(
      "specs/003-traverse/spec.md",
      "**Mockup**: `specs/../README.md`\n**Status**: Draft\n**Workflow**: record\n",
    );
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("references tmp/");
    expect(problems).toContain("**Mockup** must point under specs/");
    expect(problems).toContain("**Mockup** path does not exist");
    expect(problems).toContain("specs/../README.md");
  });

  it("accepts (manual)/(not retained) and an existing specs mockup", () => {
    write("specs/001-ok/mockup.html", "<p>x</p>");
    for (const mockup of [
      "specs/001-ok/mockup.html",
      "(manual)",
      "(not retained)",
    ]) {
      write(
        "specs/001-ok/spec.md",
        `**Mockup**: \`${mockup}\`\n**Status**: Draft\n**Workflow**: record\n`,
      );
      expect(lintSpecs(root).problems).toEqual([]);
    }
  });

  it("requires Frame requirements for mockup-frames specs", () => {
    write(
      "specs/001-frames/spec.md",
      "**Status**: Draft\n**Workflow**: mockup-frames\n",
    );
    expect(lintSpecs(root).problems.join("\n")).toContain(
      'no "## Frame requirements" section',
    );
    write(
      "specs/001-frames/spec.md",
      "**Status**: Draft\n**Workflow**: mockup-frames\n\n## Frame requirements\n",
    );
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("enforces FR/AC/task traceability and checked tasks for spec-kit specs", () => {
    const dir = "specs/001-kit";
    const specText = [
      "**Mockup**: `(manual)`",
      "**Status**: Implemented (2026-12-20)",
      "**Workflow**: spec-kit",
      "",
      "## Understanding",
      "The owner wants one observable thing checked by a focused test.",
      "",
      "## Requirements",
      "- **FR-001**: One thing.",
      "",
      "## Acceptance criteria",
      "- **AC-001** (FR-001): Checked by a test.",
      "",
    ].join("\n");
    write(`${dir}/spec.md`, specText);
    let problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("plan.md is missing");
    expect(problems).toContain("tasks.md is missing");
    expect(problems).toContain("checklist.md is missing");
    write(`${dir}/plan.md`, "# Plan\n");
    write(`${dir}/checklist.md`, "# Checklist\n");
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001, AC-001)\n");
    problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("unchecked but spec is Implemented");
    write(
      `${dir}/spec.md`,
      specText.replace("Implemented (2026-12-20)", "In progress"),
    );
    expect(lintSpecs(root).problems).toEqual([]);
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001)\n");
    expect(lintSpecs(root).problems.join("\n")).toContain(
      "no task covering AC-001",
    );
    write(
      `${dir}/tasks.md`,
      "# Tasks mention AC-001 only in the heading\n- [ ] T001 Do it (FR-001)\n",
    );
    expect(lintSpecs(root).problems.join("\n")).toContain(
      "no task covering AC-001",
    );
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-999, AC-001)\n");
    expect(lintSpecs(root).problems.join("\n")).toContain(
      "references unknown FR-999",
    );
  });

  it("rejects duplicate requirement ids and AC refs split across lines", () => {
    const dir = "specs/001-dup";
    write(
      `${dir}/spec.md`,
      [
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "## Requirements",
        "- **FR-001**: One.",
        "- **FR-001**: Again.",
        "## Acceptance criteria",
        "- **AC-001**",
        "  (FR-001): continuation line.",
      ].join("\n"),
    );
    write(`${dir}/plan.md`, "# Plan\n");
    write(`${dir}/checklist.md`, "# Checklist\n");
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001, AC-001)\n");
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("duplicate requirement id(s): FR-001");
    expect(problems).not.toContain("has no FR-### reference");
  });

  it("rejects missing, empty and placeholder Understanding on spec-kit specs", () => {
    writeSpecKit("specs/001-missing");
    expect(lintSpecs(root).problems.join("\n")).toContain(
      'no "## Understanding" section',
    );

    const bad = [
      "   \n",
      "None",
      "None.",
      "N/A",
      "TODO",
      "TBD",
      "TODO: fill this in later",
      "TBD - pending owner",
      "- TODO: fill this in later",
      "- TBD - pending owner",
      "- todo: fill this in later",
      "### Goal",
      "...",
      "<!-- Replace before implementation with the owner's confirmed paraphrase: goal, scope, assumptions/exclusions. -->",
      "- **Goal**:\n- **Scope**:\n- **Confirmed paraphrase**:",
      "- **Confirmed paraphrase**: <the owner's confirmed paraphrase>",
    ];
    for (const understanding of bad) {
      writeSpecKit("specs/001-placeholder", understanding);
      const problems = lintSpecs(root).problems.join("\n");
      expect(problems).toContain("empty or placeholder");
    }
  });

  it("rejects the scaffold's placeholder Understanding until filled", () => {
    const scaffold = createSpec(root, {
      name: "Scaffold Demo",
      today: "2026-12-20",
    });
    expect(lintSpecs(root).problems.join("\n")).toContain(
      "empty or placeholder",
    );
    const specAbs = path.join(root, scaffold.spec);
    const filled = fs
      .readFileSync(specAbs, "utf8")
      .replace(
        /## Understanding[\s\S]*?## Problem/,
        "## Understanding\n\nThe owner wants a scaffold whose understanding records the confirmed goal.\n\n## Problem",
      );
    fs.writeFileSync(specAbs, filled);
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("accepts concrete Understanding prose including the word none in a sentence", () => {
    writeSpecKit(
      "specs/001-good",
      "The owner wants a timer that remembers none of the previous settings; it resets on every launch.",
    );
    expect(lintSpecs(root).problems).toEqual([]);
    writeSpecKit(
      "specs/001-good",
      "**The owner wants a bold concrete paraphrase.**",
    );
    expect(lintSpecs(root).problems).toEqual([]);
    writeSpecKit("specs/001-good", "Todo items are sorted by date.");
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("exempts only this rule for baseline paths and fails new specs", () => {
    writeSpecKit("specs/001-legacy");
    writeSpecKit("specs/002-new");
    writeBaseline({ specs: ["specs/001-legacy"] });
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).not.toContain("specs/001-legacy/spec.md");
    expect(problems).toContain("specs/002-new/spec.md");
    expect(problems).toContain('no "## Understanding" section');
  });

  it("does not let a baseline entry waive other spec-kit rules", () => {
    write(
      "specs/001-legacy/spec.md",
      [
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "## Requirements",
        "- **FR-001**: One thing.",
      ].join("\n"),
    );
    write("specs/001-legacy/plan.md", "# Plan\n");
    write("specs/001-legacy/checklist.md", "# Checklist\n");
    write("specs/001-legacy/tasks.md", "- [ ] T001 Do it (FR-001, AC-001)\n");
    writeBaseline({ specs: ["specs/001-legacy"] });
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).not.toContain("specs/001-legacy/spec.md has no");
    expect(problems).toContain('has no "## Acceptance criteria" section');
  });

  it("reports a stale baseline entry once Understanding becomes concrete", () => {
    writeSpecKit(
      "specs/001-legacy",
      "The owner wants concrete retained understanding.",
    );
    writeBaseline({ specs: ["specs/001-legacy"] });
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("stale");
    expect(problems).toContain("specs/001-legacy");
  });

  it("validates baseline shape and entries clearly", () => {
    writeSpecKit("specs/001-legacy");
    writeBaseline({ specs: ["specs/999-missing"] });
    let problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("specs/999-missing");
    expect(problems).toContain("missing");

    write(
      "specs/002-record/spec.md",
      "**Status**: Draft\n**Workflow**: record\n",
    );
    writeBaseline({ specs: ["specs/002-record"] });
    problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("specs/002-record");
    expect(problems).toContain("spec-kit");

    writeSpecKit("specs/001-legacy");
    writeBaseline({ specs: ["specs/001-legacy", "specs/001-legacy"] });
    expect(lintSpecs(root).problems.join("\n")).toContain("duplicate");

    writeBaseline({ specs: ["specs/../escape"] });
    expect(lintSpecs(root).problems.join("\n")).toContain("malformed");

    writeBaseline({ specs: "not-an-array" });
    expect(lintSpecs(root).problems.join("\n")).toContain("specs");

    writeBaseline("{ not json");
    expect(lintSpecs(root).problems.join("\n")).toContain("baseline");
  });

  it("rejects duplicate spec numbers across folders", () => {
    write(
      "specs/001-first/spec.md",
      "**Status**: Draft\n**Workflow**: record\n",
    );
    write(
      "specs/001-second/spec.md",
      "**Status**: Draft\n**Workflow**: record\n",
    );
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("duplicate spec number 001");
    expect(problems).toContain("specs/001-first");
    expect(problems).toContain("specs/001-second");
  });

  it("does not treat a fenced ## Understanding heading as the Understanding section", () => {
    write(
      "specs/001-fenced/spec.md",
      [
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "",
        "```markdown",
        "## Understanding",
        "The owner wants a real understanding, but this is only an example.",
        "```",
        "",
        "## Requirements",
        "- **FR-001**: One thing.",
        "",
        "## Acceptance criteria",
        "- **AC-001** (FR-001): Checked by a test.",
        "",
      ].join("\n"),
    );
    write("specs/001-fenced/plan.md", "# Plan\n");
    write("specs/001-fenced/checklist.md", "# Checklist\n");
    write("specs/001-fenced/tasks.md", "- [ ] T001 Do it (FR-001, AC-001)\n");
    expect(lintSpecs(root).problems.join("\n")).toContain(
      'no "## Understanding" section',
    );
  });

  it("does not require Understanding for mockup-frames or record workflows", () => {
    write(
      "specs/001-frames/spec.md",
      "**Status**: Draft\n**Workflow**: mockup-frames\n\n## Frame requirements\n",
    );
    write(
      "specs/002-record/spec.md",
      "**Status**: Draft\n**Workflow**: record\n",
    );
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("enforces Surfaces, Journey AC, visual evidence, distinct-from and default state only after 2026-12-29", () => {
    const base = (created: string) =>
      [
        `**Created**: ${created}`,
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "",
        "## Understanding",
        "The owner wants a user-facing thing that works in the default state.",
        "",
        "## Requirements",
        "- **FR-001**: One thing.",
        "",
        "## Acceptance criteria",
        "- **AC-001** (FR-001): Checked by a test.",
        "",
      ].join("\n");
    const dir = "specs/001-new";
    const writeKit = (text: string) => {
      write(`${dir}/spec.md`, text);
      write(`${dir}/plan.md`, "# Plan\n");
      write(`${dir}/checklist.md`, "# Checklist\n");
      write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001, AC-001)\n");
    };

    writeKit(base("2026-12-29"));
    expect(lintSpecs(root).problems).toEqual([]);

    writeKit(base("2026-12-30"));
    let problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("needs a **Surfaces**: line");
    expect(problems).toContain("needs a **Default state**: line");

    writeKit(
      base("2026-12-30").replace(
        "**Workflow**: spec-kit",
        "**Workflow**: spec-kit\n**Surfaces**: none (internal, test helper)\n**Default state**: on by default (no flag)",
      ),
    );
    expect(lintSpecs(root).problems).toEqual([]);

    writeKit(
      base("2026-12-30").replace(
        "**Workflow**: spec-kit",
        "**Workflow**: spec-kit\n**Surfaces**: `src/webview/foo.ts`\n**Default state**: off by default behind flow.foo.enabled",
      ),
    );
    problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("Journey AC");
    expect(problems).toContain("**Visual evidence**");
    expect(problems).toContain("Distinct from X by Y");
    expect(problems).toContain("**Owner decision**");
    expect(problems).toContain("**Hand-test**");

    write("specs/001-new/evidence/foo.png", "png");
    writeKit(
      [
        "**Created**: 2026-12-30",
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "**Surfaces**: `src/webview/foo.ts`",
        "**Default state**: off by default behind `flow.foo.enabled`",
        "**Owner decision**: Owner asked for opt-in on 2026-12-29.",
        "**Hand-test**: Turn on `flow.foo.enabled` and open the panel.",
        "**Visual evidence**: `specs/001-new/evidence/foo.png`",
        "**Distinct from**: NOTE alerts by a dashed highlight card instead of a hue bar",
        "",
        "## Understanding",
        "The owner wants a user-facing thing that works in the default state.",
        "",
        "## Requirements",
        "- **FR-001**: One thing.",
        "",
        "## Acceptance criteria",
        "- **AC-001** (Journey, FR-001): Starting from the default state, the user opens the panel and sees it.",
        "",
      ].join("\n"),
    );
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("requires Created and allows the no-UI visual evidence exemption", () => {
    const dir = "specs/001-created";
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(
      path.join(root, `${dir}/spec.md`),
      "**Status**: Draft\n**Workflow**: record\n",
    );
    expect(lintSpecs(root).problems.join("\n")).toContain(
      "needs a **Created**: YYYY-MM-DD line",
    );

    write(
      `${dir}/spec.md`,
      [
        "**Created**: 2026-12-30",
        "**Status**: Draft",
        "**Workflow**: spec-kit",
        "**Surfaces**: `src/features/cli.ts`",
        "**Default state**: on by default",
        "**Visual evidence**: none (no UI, CLI-only output)",
        "",
        "## Understanding",
        "The owner wants a user-facing CLI flag.",
        "",
        "## Requirements",
        "- **FR-001**: One thing.",
        "",
        "## Acceptance criteria",
        "- **AC-001** (Journey, FR-001): The user runs the CLI flag and sees the result.",
        "",
      ].join("\n"),
    );
    write(`${dir}/plan.md`, "# Plan\n");
    write(`${dir}/checklist.md`, "# Checklist\n");
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001, AC-001)\n");
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("emits a non-failing advisory notice when a new non-Draft spec-kit spec lacks spec-review.md", () => {
    const dir = "specs/001-kit";
    const specText = [
      "**Created**: 2027-01-02",
      "**Mockup**: `(manual)`",
      "**Status**: In progress",
      "**Workflow**: spec-kit",
      "**Surfaces**: none (internal, test fixture)",
      "**Default state**: On by default.",
      "",
      "## Understanding",
      "The owner wants one observable thing checked by a focused test.",
      "",
      "## Requirements",
      "- **FR-001**: One thing.",
      "",
      "## Acceptance criteria",
      "- **AC-001** (FR-001): Checked by a test.",
      "",
    ].join("\n");
    write(`${dir}/spec.md`, specText);
    write(`${dir}/plan.md`, "# Plan\n");
    write(`${dir}/checklist.md`, "# Checklist\n");
    write(`${dir}/tasks.md`, "- [ ] T001 Do it (FR-001, AC-001)\n");
    const result = lintSpecs(root);
    expect(result.problems).toEqual([]);
    expect(result.advisories).toEqual([
      expect.stringContaining("has no spec-review.md"),
    ]);

    write(`${dir}/spec-review.md`, "# Spec review\n");
    expect(lintSpecs(root).advisories).toEqual([]);

    write(`${dir}/spec.md`, specText.replace("In progress", "Draft"));
    fs.rmSync(path.join(root, dir, "spec-review.md"));
    expect(lintSpecs(root).advisories).toEqual([]);

    write(`${dir}/spec.md`, specText.replace("2027-01-02", "2026-12-29"));
    expect(lintSpecs(root).advisories).toEqual([]);
    expect(lintSpecs(root).problems).toEqual([]);
  });

  it("checks escaped-defect classifications and linked regression paths", () => {
    const log = (data: unknown) =>
      write("harness/state/escaped-defects.json", JSON.stringify(data));
    write(
      "specs/001-lane/spec.md",
      "**Status**: Draft\n**Workflow**: record\n",
    );
    write("src/foo.test.ts", "test('x', () => {});\n");
    const base = {
      id: "d1",
      date: "2026-12-29",
      spec: "specs/001-lane/spec.md",
      fixLane: "lane",
      summary: "Escaped a hand-test.",
    };
    log({
      defects: [
        {
          ...base,
          classification: "seam-untested",
          status: "covered",
          regressionTests: ["src/foo.test.ts"],
        },
      ],
    });
    expect(lintSpecs(root).problems).toEqual([]);

    log({
      defects: [
        {
          ...base,
          classification: "not-real",
          status: "covered",
          regressionTests: ["src/missing.test.ts"],
        },
        {
          ...base,
          id: "d2",
          classification: "default-state",
          status: "test-pending",
          regressionTests: [],
        },
      ],
    });
    const problems = lintSpecs(root).problems.join("\n");
    expect(problems).toContain("classification must be one of");
    expect(problems).toContain(
      "linked regression test does not exist: src/missing.test.ts",
    );
    expect(problems).toContain("test-pending but has no pendingReason");

    log({
      defects: [
        {
          ...base,
          classification: "fixture-scale",
          status: "test-pending",
          regressionTests: [],
          pendingReason: "other lane",
        },
      ],
    });
    expect(lintSpecs(root).problems).toEqual([]);
  });
});
