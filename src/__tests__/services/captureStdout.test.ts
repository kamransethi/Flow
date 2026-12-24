import { captureStdout } from "../../services/uvRuntime";

const node = process.execPath;

describe("captureStdout", () => {
  it("returns stdout and stderr separately, without logging stdout", async () => {
    const logs: string[] = [];
    const result = await captureStdout(
      node,
      [
        "-e",
        "process.stdout.write(JSON.stringify({a: 40 + 2})); process.stderr.write('warn')",
      ],
      { onLog: (line) => logs.push(line) },
    );
    expect(result.code).toBe(0);
    expect(result.stdout).toBe('{"a":42}');
    expect(result.stderr).toBe("warn");
    expect(logs.join("\n")).not.toContain('{"a":42}');
    expect(logs.join("\n")).toContain("warn");
  });

  it("feeds stdin to the process", async () => {
    const result = await captureStdout(
      node,
      ["-e", "process.stdin.pipe(process.stdout)"],
      { stdin: "hello" },
    );
    expect(result.stdout).toBe("hello");
  });

  it("reports a non-zero exit code", async () => {
    const result = await captureStdout(node, ["-e", "process.exit(3)"]);
    expect(result.code).toBe(3);
    expect(result.timedOut).toBe(false);
  });

  it("kills a process that runs past the timeout", async () => {
    const result = await captureStdout(
      node,
      ["-e", "setTimeout(() => {}, 10000)"],
      { timeoutMs: 200 },
    );
    expect(result.timedOut).toBe(true);
  });

  it("rejects when the command can't be launched", async () => {
    await expect(
      captureStdout("definitely-not-a-command-157", []),
    ).rejects.toThrow(/Failed to launch/);
  });
});
