/** @jest-environment node */
/** Spec 229: build-cli injects package version and git build identity. */
import * as fs from "fs";
import * as path from "path";
import { createRequire } from "module";

const ROOT = path.resolve(__dirname, "../../..");
const lib = createRequire(__filename)(
  path.resolve(ROOT, "scripts/lib/cliBuild.js"),
) as {
  buildIdentity(options?: {
    env?: NodeJS.ProcessEnv;
    cwd?: string;
    exec?: () => string;
  }): string;
  cliDefines(version: string, build: string): Record<string, string>;
};

describe("CLI build identity", () => {
  it("produces esbuild defines for version and build", () => {
    expect(lib.cliDefines("2026.12.2401", "abc1234")).toEqual({
      __FLOW_CLI_VERSION__: '"2026.12.2401"',
      __FLOW_CLI_BUILD__: '"abc1234"',
    });
    const source = fs.readFileSync(
      path.join(ROOT, "scripts/build-cli.js"),
      "utf8",
    );
    expect(source).toContain("define: cliDefines(");
  });

  it("prefers FLOW_CLI_BUILD, then git short SHA, then dev", () => {
    expect(
      lib.buildIdentity({
        env: { FLOW_CLI_BUILD: " release-1 " },
        exec: () => {
          throw new Error("should not run");
        },
      }),
    ).toBe("release-1");
    expect(
      lib.buildIdentity({
        env: {},
        exec: () => "abc1234\n",
      }),
    ).toBe("abc1234");
    expect(
      lib.buildIdentity({
        env: {},
        exec: () => {
          throw new Error("no git");
        },
      }),
    ).toBe("dev");
  });
});
