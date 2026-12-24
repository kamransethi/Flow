/**
 * Tests for graphJsonCodec.computeGraphSnapshot's broken-link list when the
 * shared link-health report is supplied (spec 149: legacy slugs resolve).
 */
import {
  computeGraphSnapshot,
  type SnapshotLinkHealth,
} from "../../../core/graph/graphJsonCodec";
import { createSchema, ensureSqlJsLoaded } from "../../../core/graph/sqlEngine";

beforeAll(async () => {
  await ensureSqlJsLoaded();
});

describe("computeGraphSnapshot with link health", () => {
  it("drops legacy-slug entries from brokenLinks and the count", () => {
    const sql = createSchema();
    const health: SnapshotLinkHealth = {
      broken: [
        {
          from: "a.md",
          target: "other.md#old-slug",
          line: 1,
          text: "",
          linkType: "markdown",
          reason: "legacy-slug",
        },
        {
          from: "a.md",
          target: "other.md#gone",
          line: 2,
          text: "",
          linkType: "markdown",
          reason: "missing-heading",
        },
      ],
      ambiguous: [],
    };
    const snapshot = computeGraphSnapshot(sql, "/ws", health);
    expect(snapshot.brokenLinks).toEqual([
      expect.objectContaining({
        target: "other.md#gone",
        reason: "missing-heading",
      }),
    ]);
    expect(snapshot.meta.brokenLinkCount).toBe(1);
    sql.close();
  });
});

describe("computeGraphSnapshot linkGuardianIgnore (spec 155)", () => {
  it("writes the ignore text when set and omits it otherwise", () => {
    const sql = createSchema();
    const health: SnapshotLinkHealth = { broken: [], ambiguous: [] };
    const withText = computeGraphSnapshot(sql, "/ws", health, "dist/\nout/");
    expect(withText.linkGuardianIgnore).toBe("dist/\nout/");
    const without = computeGraphSnapshot(sql, "/ws", health);
    expect("linkGuardianIgnore" in without).toBe(false);
    const empty = computeGraphSnapshot(sql, "/ws", health, "");
    expect("linkGuardianIgnore" in empty).toBe(false);
    expect(withText.meta.version).toBe(without.meta.version);
    sql.close();
  });
});
