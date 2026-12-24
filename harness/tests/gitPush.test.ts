/** @jest-environment node */
/**
 * ADR 0033: lifecycle push helper. Uses a fake git runner so no network or
 * repository is touched; proves the exact push args, non-force, main refusal
 * and recovery text on failure.
 */
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const { pushBranch } = createRequire(__filename)(
  path.join(REPO, "harness/lib/gitPush.js"),
) as {
  pushBranch(
    repo: string,
    branch?: string,
    opts?: {
      run: (
        repo: string,
        args: string[],
      ) => {
        status: number | null;
        stdout?: string;
        stderr?: string;
        error?: Error;
      };
    },
  ): string;
};

describe("pushBranch", () => {
  it("pushes only the finished base branch without force flags", () => {
    const calls: Array<{ repo: string; args: string[] }> = [];
    const out = pushBranch("/repo", "develop", {
      run: (repo, args) => {
        calls.push({ repo, args });
        return { status: 0, stdout: "ok\n" };
      },
    });
    expect(calls).toEqual([
      { repo: "/repo", args: ["push", "origin", "develop"] },
    ]);
    expect(out).toBe("ok\n");
  });

  it("keeps local commits and prints a recovery command on failure", () => {
    const calls: string[][] = [];
    expect(() =>
      pushBranch("/repo", "develop", {
        run: (_repo, args) => {
          calls.push(args);
          return {
            status: 128,
            stderr: "fatal: rejected\n",
            stdout: "",
          };
        },
      }),
    ).toThrow(
      /git push origin develop failed:\nfatal: rejected[\s\S]*Local commits are kept[\s\S]*git push origin develop/,
    );
    // The rejected push tried one non-rebasing pull, never a force flag.
    expect(calls).toEqual([
      ["push", "origin", "develop"],
      ["pull", "--no-rebase", "origin", "develop"],
    ]);
    expect(calls.flat().some((arg) => /--force|-f$/.test(arg))).toBe(false);
  });

  it("pulls without rebasing and retries a rejected non-fast-forward push once (spec 209)", () => {
    const calls: string[][] = [];
    let pushes = 0;
    const out = pushBranch("/repo", "develop", {
      run: (_repo, args) => {
        calls.push(args);
        if (args[0] === "push") {
          pushes++;
          return pushes === 1
            ? {
                status: 1,
                stderr:
                  "! [rejected] develop -> develop (non-fast-forward)\nerror: failed to push\n",
              }
            : { status: 0, stdout: "pushed\n" };
        }
        return { status: 0, stdout: "" };
      },
    });
    expect(out).toBe("pushed\n");
    expect(calls).toEqual([
      ["push", "origin", "develop"],
      ["pull", "--no-rebase", "origin", "develop"],
      ["push", "origin", "develop"],
    ]);
  });

  it("falls back to the recovery error when the pull before retry fails (spec 209)", () => {
    const calls: string[][] = [];
    expect(() =>
      pushBranch("/repo", "develop", {
        run: (_repo, args) => {
          calls.push(args);
          if (args[0] === "pull")
            return { status: 1, stderr: "error: cannot pull\n" };
          return {
            status: 1,
            stderr: "! [rejected] develop -> develop (fetch first)\n",
          };
        },
      }),
    ).toThrow(
      /The recovery pull \(git pull --no-rebase origin develop\) failed:\nerror: cannot pull[\s\S]*git merge --abort[\s\S]*Local commits are kept/,
    );
    expect(calls).toEqual([
      ["push", "origin", "develop"],
      ["pull", "--no-rebase", "origin", "develop"],
    ]);
  });

  it("reports a spawn error with the recovery command", () => {
    expect(() =>
      pushBranch("/repo", "develop", {
        run: () => ({ status: null, error: new Error("git missing") }),
      }),
    ).toThrow(/could not start: git missing[\s\S]*git push origin develop/);
  });

  it("refuses to push main or master", () => {
    const run = jest.fn();
    expect(() => pushBranch("/repo", "main", { run })).toThrow(
      /Refusing to push main/,
    );
    expect(() => pushBranch("/repo", "master", { run })).toThrow(
      /Refusing to push master/,
    );
    expect(run).not.toHaveBeenCalled();
  });
});
