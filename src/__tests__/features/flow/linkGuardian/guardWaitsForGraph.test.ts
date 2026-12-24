/** @jest-environment node */

/**
 * Spec 172 A2.4: the Link Guardian waits for the graph to load instead of
 * skipping when a rename, move or delete happens during the load.
 */

import type { GraphDatabase } from "../../../../core/graph/database";
import {
  awaitGraph,
  getDbWhenReady,
  getOrOpenGraph,
  forgetGraphLoad,
} from "../../../../features/flow/flowState";

const WS = "/ws-guard";
const fakeDb = {} as GraphDatabase;

function deferredGraph(): () => void {
  let resolveOpen: (db: GraphDatabase) => void = () => undefined;
  void getOrOpenGraph(
    WS,
    () =>
      new Promise<GraphDatabase>((r) => {
        resolveOpen = r;
      }),
  );
  return () => resolveOpen(fakeDb);
}

afterEach(() => forgetGraphLoad());

describe("getDbWhenReady", () => {
  it("returns the database once the graph loads", async () => {
    const finish = deferredGraph();
    const registry: { db?: GraphDatabase } = {};
    const pending = getDbWhenReady(WS, () => registry.db, 5_000);
    registry.db = fakeDb;
    finish();
    await expect(pending).resolves.toBe(fakeDb);
  });

  it("gives up after the timeout", async () => {
    await expect(getDbWhenReady(WS, () => undefined, 10)).resolves.toBe(
      undefined,
    );
    await expect(awaitGraph(WS, 10)).resolves.toBe(false);
  });
});
