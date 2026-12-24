/** @jest-environment node */
/**
 * ADR 0019: the file-backed wave manifest in harness/config/waves.json. These
 * tests cover validation, ordering and the OpenCode invocation, not the
 * feature lifecycle (see waveRunner.test.ts).
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const queue = createRequire(__filename)(
  path.join(REPO, "harness/lib/waveQueue.js"),
) as {
  MANIFEST_FILE: string;
  STATUSES: string[];
  parseManifest(text: string, file?: string): Manifest;
  validateManifest(data: unknown, file?: string): Manifest;
  readManifest(repo: string): Manifest;
  writeManifest(repo: string, manifest: Manifest): void;
  findWave(manifest: Manifest, id: string): Wave;
  waveByBranch(manifest: Manifest, branch: string): Wave;
  doneCount(manifest: Manifest): number;
  nextWave(manifest: Manifest): Wave | null;
  setWaveStatus(
    wave: Wave,
    status: string,
    fields?: Record<string, unknown>,
  ): Wave;
  worktreePath(main: string, wave: Wave): string;
  waveLogRel(wave: Wave): string;
  waveLogPath(main: string, wave: Wave): string;
  kickoffMessage(wave: Wave): string;
  buildOpencodeArgs(manifest: Manifest, wave: Wave): string[];
};

interface Wave {
  id: string;
  title: string;
  name: string;
  branch: string;
  spec: string;
  plan: string;
  status: string;
  tasks?: string[];
  model?: string | null;
  startedAt?: string;
  failedAt?: string;
  failedStage?: string;
  error?: string;
  [key: string]: unknown;
}

interface Manifest {
  base?: string;
  agent?: string;
  model?: string | null;
  waves: Wave[];
}

function wave(id: string, status = "pending"): Wave {
  return {
    id,
    title: `Wave ${id}`,
    name: `arch-${id}`,
    branch: `arch-${id}`,
    spec: `specs/${id}/spec.md`,
    plan: `specs/${id}/plan.md`,
    status,
  };
}

function manifest(...waves: Wave[]): Manifest {
  return { base: "develop", agent: "flow-wave", waves };
}

function invalid(data: unknown): string {
  try {
    queue.validateManifest(data);
    return "";
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

describe("wave manifest validation", () => {
  it("accepts an ordered manifest and keeps it as written", () => {
    const data = manifest(wave("wave-0"), wave("wave-1"));
    expect(queue.validateManifest(data)).toBe(data);
    expect(queue.parseManifest(JSON.stringify(data))).toEqual(data);
  });

  it("accepts an empty queue with wrapper settings only", () => {
    const empty: Manifest = { base: "develop", agent: "flow-wave", waves: [] };
    expect(queue.validateManifest(empty)).toBe(empty);
    expect(queue.nextWave(empty)).toBeNull();
    expect(queue.doneCount(empty)).toBe(0);
  });

  it("keeps the tracked manifest valid with no dangling wave spec paths", () => {
    const data = queue.readManifest(REPO);
    for (const item of data.waves) {
      expect(fs.existsSync(path.join(REPO, item.spec))).toBe(true);
      expect(fs.existsSync(path.join(REPO, item.plan))).toBe(true);
    }
  });

  it("accepts a spec-phase entry with a non-empty unique T-id task list", () => {
    const phase: Wave = { ...wave("phase-0"), tasks: ["T002", "T007"] };
    const data = manifest(phase);
    expect(queue.validateManifest(data)).toBe(data);
    expect(queue.parseManifest(JSON.stringify(data))).toEqual(data);
  });

  it("rejects empty, malformed, duplicate and non-array tasks", () => {
    const base = wave("phase-0");
    expect(invalid({ waves: [{ ...base, tasks: [] }] })).toMatch(
      /waves\[0\]\.tasks/,
    );
    expect(invalid({ waves: [{ ...base, tasks: "T001" }] })).toMatch(
      /waves\[0\]\.tasks/,
    );
    expect(invalid({ waves: [{ ...base, tasks: ["T1a"] }] })).toMatch(
      /waves\[0\]\.tasks/,
    );
    expect(invalid({ waves: [{ ...base, tasks: ["002"] }] })).toMatch(
      /waves\[0\]\.tasks/,
    );
    expect(invalid({ waves: [{ ...base, tasks: [2] }] })).toMatch(
      /waves\[0\]\.tasks/,
    );
    expect(invalid({ waves: [{ ...base, tasks: ["T002", "T002"] }] })).toMatch(
      /duplicate task/,
    );
  });

  it("enqueues spec 198 phases B–D as spec-phase entries", () => {
    const data = queue.parseManifest(
      fs.readFileSync(path.join(REPO, queue.MANIFEST_FILE), "utf8"),
      queue.MANIFEST_FILE,
    );
    const phases = data.waves.filter((item) => item.id.startsWith("spec-198-"));
    expect(phases.map((phase) => phase.id)).toEqual([
      "spec-198-b",
      "spec-198-c",
      "spec-198-d",
    ]);
    const expected = [
      {
        id: "spec-198-b",
        title: "Spec 198 Phase B — DMN",
        name: "spec-198-b-dmn",
        branch: "spec-198-b-dmn",
        tasks: ["T002", "T003", "T004", "T005", "T006", "T007"],
      },
      {
        id: "spec-198-c",
        title: "Spec 198 Phase C — Forms",
        name: "spec-198-c-forms",
        branch: "spec-198-c-forms",
        tasks: ["T008", "T009", "T010", "T011"],
      },
      {
        id: "spec-198-d",
        title: "Spec 198 Phase D — Closeout",
        name: "spec-198-d-closeout",
        branch: "spec-198-d-closeout",
        tasks: ["T012", "T013"],
      },
    ];
    for (const entry of expected) {
      const item = phases.find((phase) => phase.id === entry.id);
      expect(item).toMatchObject({
        ...entry,
        spec: "specs/198-dmn-form-modelers/spec.md",
        plan: "specs/198-dmn-form-modelers/plan.md",
      });
      expect(["pending", "running", "done"]).toContain(item?.status);
    }
  });

  it("rejects a malformed manifest", () => {
    expect(invalid(null)).toMatch(/JSON object/);
    expect(invalid([])).toMatch(/JSON object/);
    expect(invalid({ waves: "x" })).toMatch(/must be an array/);
    expect(invalid({ base: " ", waves: [wave("wave-0")] })).toMatch(/base/);
    expect(invalid({ agent: "", waves: [wave("wave-0")] })).toMatch(/agent/);
    expect(invalid({ model: "", waves: [wave("wave-0")] })).toMatch(/model/);
  });

  it("rejects a wave without its required fields", () => {
    const bad = { ...wave("wave-0"), plan: "" };
    expect(invalid({ waves: [bad] })).toMatch(/waves\[0\]\.plan/);
    const missing = { ...wave("wave-0") } as Partial<Wave>;
    delete missing.branch;
    expect(invalid({ waves: [missing] })).toMatch(/waves\[0\]\.branch/);
  });

  it("rejects unsafe ids, worktree names, branches and paths", () => {
    expect(invalid({ waves: [{ ...wave("Wave 0") }] })).toMatch(/lowercase/);
    expect(
      invalid({ waves: [{ ...wave("wave-0"), name: "../escape" }] }),
    ).toMatch(/safe worktree/);
    expect(
      invalid({ waves: [{ ...wave("wave-0"), branch: "../escape" }] }),
    ).toMatch(/safe branch/);
    expect(
      invalid({ waves: [{ ...wave("wave-0"), branch: "/root" }] }),
    ).toMatch(/safe branch/);
    expect(
      invalid({ waves: [{ ...wave("wave-0"), spec: "C:\\tmp\\spec.md" }] }),
    ).toMatch(/repo-relative/);
    expect(
      invalid({ waves: [{ ...wave("wave-0"), plan: "../plan.md" }] }),
    ).toMatch(/repo-relative/);
  });

  it("rejects unknown statuses, duplicate ids and duplicate branches", () => {
    expect(invalid({ waves: [wave("wave-0", "queued")] })).toMatch(/status/);
    expect(invalid({ waves: [wave("wave-0"), wave("wave-0")] })).toMatch(
      /duplicate wave id/,
    );
    const sameName = { ...wave("wave-1"), name: "arch-wave-0" };
    expect(invalid({ waves: [wave("wave-0"), sameName] })).toMatch(
      /duplicate wave name/,
    );
    const sameBranch = { ...wave("wave-1"), branch: "arch-wave-0" };
    expect(invalid({ waves: [wave("wave-0"), sameBranch] })).toMatch(
      /duplicate wave branch/,
    );
  });

  it("reports invalid JSON with the manifest name", () => {
    expect(() =>
      queue.parseManifest("{ nope", "harness/config/waves.json"),
    ).toThrow(/harness\/config\/waves\.json: is not valid JSON/);
  });
});

describe("wave ordering", () => {
  it("returns the first pending wave and skips done waves", () => {
    expect(queue.nextWave(manifest(wave("wave-0"), wave("wave-1")))?.id).toBe(
      "wave-0",
    );
    expect(
      queue.nextWave(manifest(wave("wave-0", "done"), wave("wave-1")))?.id,
    ).toBe("wave-1");
  });

  it("refuses to skip a running or failed wave", () => {
    expect(() =>
      queue.nextWave(manifest(wave("wave-0", "running"), wave("wave-1"))),
    ).toThrow(/wave-0 is running/);
    expect(() =>
      queue.nextWave(manifest(wave("wave-0", "failed"), wave("wave-1"))),
    ).toThrow(/wave-0 is failed/);
  });

  it("returns null only when every wave is done", () => {
    expect(queue.nextWave(manifest(wave("wave-0", "done")))).toBeNull();
    expect(
      queue.doneCount(manifest(wave("wave-0", "done"), wave("wave-1"))),
    ).toBe(1);
  });

  it("finds waves by id and branch with useful errors", () => {
    const data = manifest(wave("wave-0"), wave("wave-1"));
    expect(queue.findWave(data, "wave-1").id).toBe("wave-1");
    expect(queue.waveByBranch(data, "arch-wave-1").id).toBe("wave-1");
    expect(() => queue.findWave(data, "wave-9")).toThrow(
      /Unknown wave "wave-9"/,
    );
    expect(() => queue.waveByBranch(data, "other")).toThrow(
      /not a wave branch/,
    );
  });
});

describe("wave state and paths", () => {
  it("replaces runtime fields when the status changes", () => {
    const item = wave("wave-0");
    queue.setWaveStatus(item, "failed", {
      startedAt: "start",
      failedAt: "end",
      failedStage: "launch",
      error: "boom",
    });
    expect(item).toMatchObject({
      status: "failed",
      startedAt: "start",
      failedAt: "end",
      failedStage: "launch",
      error: "boom",
    });
    queue.setWaveStatus(item, "done", { completedAt: "done" });
    expect(item.status).toBe("done");
    expect(item.completedAt).toBe("done");
    expect(item.failedAt).toBeUndefined();
    expect(item.failedStage).toBeUndefined();
    expect(item.error).toBeUndefined();
  });

  it("builds worktree and log paths under the main checkout", () => {
    const item = wave("wave-0");
    expect(queue.worktreePath("R", item)).toBe(
      path.join("R", ".opencode", "worktrees", "arch-wave-0"),
    );
    expect(queue.waveLogRel(item)).toBe("tmp/waves/wave-0.log");
    expect(queue.waveLogPath("R", item)).toBe(
      path.join("R", "tmp", "waves", "wave-0.log"),
    );
  });
});

describe("OpenCode invocation", () => {
  it("starts a fresh unattended session with the plan attached", () => {
    const item = wave("wave-0");
    const args = queue.buildOpencodeArgs(manifest(item), item);
    expect(args).toEqual([
      "run",
      "--agent",
      "flow-wave",
      "--auto",
      "--title",
      "wave-0: Wave wave-0",
      "--file",
      "specs/wave-0/plan.md",
      queue.kickoffMessage(item),
    ]);
    expect(queue.kickoffMessage(item)).toBe(
      "Execute Flow refactor wave wave-0 (Wave wave-0) in this worktree. Follow .opencode/agents/flow-wave.md and the attached plan.",
    );
  });

  it("names the task range in a spec-phase kickoff and just the id for a single task", () => {
    const phase: Wave = {
      ...wave("spec-198-b"),
      title: "Spec 198 Phase B — DMN",
      tasks: ["T002", "T003", "T004", "T005", "T006", "T007"],
    };
    expect(queue.kickoffMessage(phase)).toBe(
      "Execute Flow spec phase spec-198-b (Spec 198 Phase B — DMN) in this worktree: tasks T002–T007 only. Follow .opencode/agents/flow-wave.md and the attached plan.",
    );
    expect(queue.kickoffMessage({ ...phase, tasks: ["T012"] })).toBe(
      "Execute Flow spec phase spec-198-b (Spec 198 Phase B — DMN) in this worktree: tasks T012 only. Follow .opencode/agents/flow-wave.md and the attached plan.",
    );
  });

  it("uses a wave model over the manifest model and omits --model when unset", () => {
    const item = wave("wave-0");
    expect(queue.buildOpencodeArgs(manifest(item), item)).not.toContain(
      "--model",
    );
    expect(
      queue.buildOpencodeArgs(
        { ...manifest(item), model: "provider/manifest" },
        item,
      ),
    ).toContain("--model");
    expect(
      queue.buildOpencodeArgs(
        { ...manifest(item), model: "provider/manifest" },
        { ...item, model: "provider/wave" },
      ),
    ).toEqual(expect.arrayContaining(["--model", "provider/wave"]));
  });
});

describe("manifest files", () => {
  let root: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "wave-queue-"));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("writes and reads the manifest atomically", () => {
    const data = manifest(wave("wave-0"));
    queue.writeManifest(root, data);
    expect(
      fs.readFileSync(path.join(root, queue.MANIFEST_FILE), "utf8"),
    ).toContain('"wave-0"');
    expect(queue.readManifest(root)).toEqual(data);
  });

  it("fails clearly when the manifest is missing", () => {
    expect(() => queue.readManifest(root)).toThrow(
      /Cannot read harness\/config\/waves.json/,
    );
  });
});
