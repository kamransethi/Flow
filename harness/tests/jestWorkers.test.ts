/** @jest-environment node */
/**
 * Jest's worker cap comes from the machine's RAM so a 24 GB machine does not
 * thrash under CPU-based defaults; FLOW_JEST_WORKERS overrides it.
 */
import * as path from "path";
import { createRequire } from "module";

const { jestMaxWorkers } = createRequire(__filename)(
  path.join(__dirname, "../lib/jestWorkers.js"),
) as {
  jestMaxWorkers(opts: {
    totalMemory?: number;
    parallelism?: number;
    override?: string;
  }): number;
};

const GB = 1024 ** 3;

describe("jestMaxWorkers", () => {
  it("caps a 24 GB 12-CPU machine at 4 workers", () => {
    expect(jestMaxWorkers({ totalMemory: 24 * GB, parallelism: 12 })).toBe(4);
  });

  it("scales with RAM and stays below the CPU default", () => {
    expect(jestMaxWorkers({ totalMemory: 8 * GB, parallelism: 12 })).toBe(1);
    expect(jestMaxWorkers({ totalMemory: 32 * GB, parallelism: 12 })).toBe(6);
    expect(jestMaxWorkers({ totalMemory: 64 * GB, parallelism: 4 })).toBe(3);
  });

  it("honours FLOW_JEST_WORKERS and ignores invalid values", () => {
    expect(
      jestMaxWorkers({
        totalMemory: 24 * GB,
        parallelism: 12,
        override: "7",
      }),
    ).toBe(7);
    expect(
      jestMaxWorkers({
        totalMemory: 24 * GB,
        parallelism: 12,
        override: "nope",
      }),
    ).toBe(4);
  });
});
