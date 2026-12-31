/** @jest-environment node */
/**
 * Regression guard for the lane-hang root cause: unattended lanes must not
 * block on the question tool or leave background jobs/processes running after
 * the final report (evidence: stuck question call and orphaned ssh job).
 */
import * as fs from "fs";
import * as path from "path";

const REPO = path.resolve(__dirname, "../..");

describe("lane exit hygiene rules", () => {
  it("AGENTS.md forbids blocking questions and lingering background jobs", () => {
    const text = fs.readFileSync(path.join(REPO, "AGENTS.md"), "utf8");
    expect(text).toContain(
      "Unattended `flow-wave` runs never ask the owner: they stop and report a blocker instead",
    );
    expect(text).toContain(
      "parallel lane sessions also never call the `question` tool",
    );
    expect(text).toContain("never pass `background: true`");
    expect(text).toContain(
      "no pending tool call, background job or child process",
    );
  });

  it("flow-wave agent forbids question calls and lingering jobs", () => {
    const text = fs.readFileSync(
      path.join(REPO, ".opencode/agents/flow-wave.md"),
      "utf8",
    );
    expect(text).toContain("Never call the `question` tool");
    expect(text).toContain("do not pass `background: true`");
  });
});
