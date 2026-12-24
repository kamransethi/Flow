/** Spec 153 G2: ratchet files may not rise without a stated reason. */

import * as path from "path";
import { createRequire } from "module";

const load = createRequire(__filename);
const { flattenNumbers, budgetNumbers, increases, hasReasonLine } = load(
  path.resolve(__dirname, "../lib/ratchetIncrease.js"),
) as {
  flattenNumbers: (v: unknown) => Record<string, number>;
  budgetNumbers: (s: string) => Record<string, number>;
  increases: (
    a: Record<string, number>,
    b: Record<string, number>,
  ) => Array<{ key: string; was: number; now: number }>;
  hasReasonLine: (m: string[]) => boolean;
};

describe("ratchet increase detection", () => {
  it("flattens nested baseline counts", () => {
    expect(flattenNumbers({ a: { "x.ts": 3 }, b: { y: 1 } })).toEqual({
      "a.x.ts": 3,
      "b.y": 1,
    });
  });

  it("reports a raised count and a new non-zero entry, not a drop", () => {
    const before = { "a.x.ts": 3, "a.y.ts": 5 };
    const after = { "a.x.ts": 4, "a.y.ts": 2, "a.z.ts": 1 };
    expect(increases(before, after)).toEqual([
      { key: "a.x.ts", was: 3, now: 4 },
      { key: "a.z.ts", was: 0, now: 1 },
    ]);
  });

  it("reads byte budgets", () => {
    expect(
      budgetNumbers(
        'const B = {\n  "webview.js": 9806208, // x\n  "a.css": 5,\n}',
      ),
    ).toEqual({ "webview.js": 9806208, "a.css": 5 });
  });

  it("accepts a Ratchet-increase reason line only with text", () => {
    expect(
      hasReasonLine(["feat: x\n\nRatchet-increase: new legacy file"]),
    ).toBe(true);
    expect(hasReasonLine(["feat: x\n\nRatchet-increase:"])).toBe(false);
    expect(hasReasonLine(["feat: x"])).toBe(false);
  });
});
