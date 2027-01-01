/** @jest-environment node */
/**
 * Spec 279: reviewer model preflight reads the pinned model from the reviewer
 * agent frontmatter and checks it against `opencode models`.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/reviewerModel.js"),
) as {
  REVIEWER_AGENT_FILES: string[];
  checkReviewerModels(
    root: string,
    opts?: {
      run?: () => {
        status: number;
        stdout?: string;
        stderr?: string;
        error?: Error;
      };
    },
  ): {
    ok: boolean;
    models: Array<{
      agent: string;
      file: string;
      model: string | null;
      available: boolean;
    }>;
    reason: string | null;
  };
  formatReviewerModelStatus(result: {
    ok: boolean;
    models: Array<{
      agent: string;
      file: string;
      model: string | null;
      available: boolean;
    }>;
    reason: string | null;
  }): string | null;
  parseModelsOutput(text: string): Set<string>;
  readPinnedModel(text: string): string | null;
  readReviewerModels(
    root: string,
  ): Array<{ agent: string; file: string; model: string | null }>;
};
const cli = createRequire(__filename)(
  path.join(REPO, "harness/bin/check-review-model.js"),
) as {
  main(opts?: {
    root?: string;
    run?: () => {
      status: number;
      stdout?: string;
      stderr?: string;
      error?: Error;
    };
  }): number;
};

const MODEL = "openrouter/~z-ai/glm-flash-latest";

function agentFile(model = MODEL): string {
  return [
    "---",
    "description: reviewer",
    `model: ${model}`,
    "mode: subagent",
    "---",
    "",
    "Review.",
    "",
  ].join("\n");
}

let root = "";

function setupRoot(): void {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "reviewer-model-"));
  fs.mkdirSync(path.join(root, ".opencode", "agents"), { recursive: true });
  for (const file of lib.REVIEWER_AGENT_FILES) {
    fs.writeFileSync(path.join(root, file), agentFile());
  }
}

afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = "";
});

describe("reviewerModel", () => {
  it("parses the model from frontmatter and ignores it outside frontmatter", () => {
    expect(lib.readPinnedModel(agentFile())).toBe(MODEL);
    expect(lib.readPinnedModel("model: not-frontmatter\n")).toBeNull();
    expect(
      lib.readPinnedModel("---\ndescription: x\n---\nmodel: nope\n"),
    ).toBeNull();
  });

  it("reads the pinned models of the repo reviewer agents", () => {
    const models = lib.readReviewerModels(REPO);
    expect(models.map((entry) => entry.file)).toEqual(lib.REVIEWER_AGENT_FILES);
    for (const entry of models) expect(entry.model).toBe(MODEL);
  });

  it("passes when every pinned model is listed by opencode models", () => {
    setupRoot();
    const result = lib.checkReviewerModels(root, {
      run: () => ({ status: 0, stdout: `${MODEL}\nopencode-go/glm-5.4\n` }),
    });
    expect(result.ok).toBe(true);
    expect(result.models.every((entry) => entry.available)).toBe(true);
    expect(result.reason).toBeNull();
    expect(lib.formatReviewerModelStatus(result)).toContain(MODEL);
  });

  it("fails when a pinned model is missing from the catalog", () => {
    setupRoot();
    const result = lib.checkReviewerModels(root, {
      run: () => ({ status: 0, stdout: "opencode-go/glm-5.4\n" }),
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain(`unavailable: ${MODEL}`);
    expect(lib.formatReviewerModelStatus(result)).toMatch(
      /REVIEWER MODEL WARNING/,
    );
  });

  it("fails when opencode models errors", () => {
    setupRoot();
    const result = lib.checkReviewerModels(root, {
      run: () => ({ status: 1, stderr: "provider not configured" }),
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(
      /opencode models failed: provider not configured/,
    );
  });

  it("fails when an agent has no model pin", () => {
    setupRoot();
    fs.writeFileSync(
      path.join(root, lib.REVIEWER_AGENT_FILES[0]),
      "---\ndescription: reviewer\n---\n",
    );
    const result = lib.checkReviewerModels(root, {
      run: () => ({ status: 0, stdout: `${MODEL}\n` }),
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/missing model pin/);
  });

  it("CLI exits 1 on an unavailable model and 0 when available", () => {
    setupRoot();
    const logs: string[] = [];
    const spy = jest.spyOn(console, "log").mockImplementation((line) => {
      logs.push(String(line));
    });
    try {
      expect(
        cli.main({
          root,
          run: () => ({ status: 0, stdout: `${MODEL}\n` }),
        }),
      ).toBe(0);
      expect(
        cli.main({
          root,
          run: () => ({ status: 0, stdout: "opencode-go/glm-5.4\n" }),
        }),
      ).toBe(1);
    } finally {
      spy.mockRestore();
    }
    expect(logs.join("\n")).toMatch(/check:review-model\s+OK/);
    expect(logs.join("\n")).toMatch(
      /unavailable: openrouter\/~z-ai\/glm-flash-latest/,
    );
  });
});
