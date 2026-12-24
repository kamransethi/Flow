/** @jest-environment node */
import {
  captureProcess,
  translateInstallError,
} from "../../services/uvRuntime";

describe("translateInstallError", () => {
  it("returns the original uv/pip error message", () => {
    expect(translateInstallError("proxy authentication required (407)")).toBe(
      "proxy authentication required (407)",
    );
  });
});

describe("captureProcess", () => {
  it("logs the command and its output, and resolves a non-zero exit", async () => {
    const lines: string[] = [];
    const r = await captureProcess(
      process.execPath,
      ["-e", "console.log('hello'); process.exit(3)"],
      (l) => lines.push(l),
    );
    expect(r.code).toBe(3);
    expect(r.output).toContain("hello");
    expect(lines[0]).toBe(
      `$ ${process.execPath} -e console.log('hello'); process.exit(3)`,
    );
    expect(lines).toContain("hello");
    expect(lines).toContain("(exit code 3)");
  });

  it("rejects when the command can't be launched", async () => {
    await expect(
      captureProcess("definitely-not-a-binary-xyz", []),
    ).rejects.toThrow(/Failed to launch/);
  });
});
