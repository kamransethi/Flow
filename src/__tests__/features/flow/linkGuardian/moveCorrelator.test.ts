/** @jest-environment node */

import {
  DEFAULT_BURST_CAP,
  DEFAULT_CORRELATION_WINDOW_MS,
  MoveCorrelator,
  type MoveCorrelatorOptions,
} from "../../../../features/flow/linkGuardian/moveCorrelator";

function setup(options: Omit<MoveCorrelatorOptions, "now"> = {}) {
  let clock = 0;
  const correlator = new MoveCorrelator({
    windowMs: 1000,
    now: () => clock,
    ...options,
  });
  return {
    correlator,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("MoveCorrelator", () => {
  it("has short default window and bounded default burst cap", () => {
    expect(DEFAULT_CORRELATION_WINDOW_MS).toBe(2000);
    expect(DEFAULT_BURST_CAP).toBe(200);
  });

  it("pairs a delete and create with equal hash into one move when the window closes", () => {
    const { correlator, advance } = setup();
    expect(
      correlator.record({ kind: "deleted", path: "vault/old.md", hash: "h1" }),
    ).toEqual([]);
    advance(400);
    expect(
      correlator.record({ kind: "created", path: "vault/new.md", hash: "h1" }),
    ).toEqual([]);

    advance(599);
    expect(correlator.flush()).toEqual([]);
    advance(1);
    expect(correlator.flush()).toEqual([
      { kind: "move", oldPath: "vault/old.md", newPath: "vault/new.md" },
    ]);
    // The pair is consumed: a second flush emits nothing.
    expect(correlator.flush()).toEqual([]);
  });

  it("reports an unpaired delete with its hash", () => {
    const { correlator, advance } = setup();
    correlator.record({ kind: "deleted", path: "vault/gone.md", hash: "h2" });
    advance(999);
    expect(correlator.flush()).toEqual([]);
    advance(1);
    expect(correlator.flush()).toEqual([
      { kind: "delete", path: "vault/gone.md", hash: "h2" },
    ]);
  });

  it("reports an unpaired create as a new file", () => {
    const { correlator, advance } = setup();
    correlator.record({ kind: "created", path: "vault/new.md", hash: "h3" });
    advance(1000);
    expect(correlator.flush()).toEqual([
      { kind: "create", path: "vault/new.md" },
    ]);
  });

  it("does not pair a delete and create with mismatched hashes", () => {
    const { correlator, advance } = setup();
    correlator.record({ kind: "deleted", path: "vault/old.md", hash: "h4" });
    correlator.record({ kind: "created", path: "vault/new.md", hash: "h5" });
    advance(1000);
    expect(correlator.flush()).toEqual([
      { kind: "delete", path: "vault/old.md", hash: "h4" },
      { kind: "create", path: "vault/new.md" },
    ]);
  });

  it("does not pair a create outside the delete's window", () => {
    const { correlator, advance } = setup();
    correlator.record({ kind: "deleted", path: "vault/old.md", hash: "h6" });
    advance(1500);
    correlator.record({ kind: "created", path: "vault/new.md", hash: "h6" });
    expect(correlator.flush()).toEqual([
      { kind: "delete", path: "vault/old.md", hash: "h6" },
    ]);
    advance(1000);
    expect(correlator.flush()).toEqual([
      { kind: "create", path: "vault/new.md" },
    ]);
  });

  it("leaves ambiguous multi-candidate hashes unpaired", () => {
    const { correlator, advance } = setup();
    correlator.record({ kind: "deleted", path: "vault/a.md", hash: "same" });
    correlator.record({ kind: "deleted", path: "vault/b.md", hash: "same" });
    correlator.record({ kind: "created", path: "vault/c.md", hash: "same" });
    advance(1000);
    expect(correlator.flush()).toEqual([
      { kind: "delete", path: "vault/a.md", hash: "same" },
      { kind: "delete", path: "vault/b.md", hash: "same" },
      { kind: "create", path: "vault/c.md" },
    ]);
  });

  it("skips correlation and emits one bulk decision when pending deletes exceed the cap", () => {
    const { correlator, advance } = setup({ burstCap: 3 });
    expect(
      correlator.record({ kind: "deleted", path: "a.md", hash: "h1" }),
    ).toEqual([]);
    correlator.record({ kind: "deleted", path: "b.md", hash: "h2" });
    correlator.record({ kind: "deleted", path: "c.md", hash: "h3" });
    expect(
      correlator.record({ kind: "deleted", path: "d.md", hash: "h4" }),
    ).toEqual([{ kind: "bulk" }]);

    // Creates arriving in the same burst are absorbed without pairing.
    expect(
      correlator.record({ kind: "created", path: "x.md", hash: "h5" }),
    ).toEqual([]);
    advance(1000);
    expect(correlator.flush()).toEqual([]);

    // After the burst goes quiet, normal pairing resumes.
    correlator.record({ kind: "deleted", path: "q.md", hash: "h9" });
    correlator.record({ kind: "created", path: "r.md", hash: "h9" });
    advance(1000);
    expect(correlator.flush()).toEqual([
      { kind: "move", oldPath: "q.md", newPath: "r.md" },
    ]);
  });

  it("folds N paired files under a shared old/new prefix into one folder move", () => {
    const { correlator, advance } = setup();
    correlator.record({
      kind: "deleted",
      path: "vault/old/a.md",
      hash: "a",
    });
    correlator.record({
      kind: "created",
      path: "vault/new/a.md",
      hash: "a",
    });
    correlator.record({
      kind: "deleted",
      path: "vault/old/sub/b.md",
      hash: "b",
    });
    correlator.record({
      kind: "created",
      path: "vault/new/sub/b.md",
      hash: "b",
    });
    advance(1000);
    expect(correlator.flush()).toEqual([
      {
        kind: "move",
        oldPath: "vault/old",
        newPath: "vault/new",
        isDirectory: true,
      },
    ]);
  });

  it("folds folder moves on Windows separators too", () => {
    const { correlator, advance } = setup();
    correlator.record({
      kind: "deleted",
      path: "C:\\vault\\old\\a.md",
      hash: "a",
    });
    correlator.record({
      kind: "created",
      path: "C:\\vault\\new\\a.md",
      hash: "a",
    });
    correlator.record({
      kind: "deleted",
      path: "C:\\vault\\old\\b.md",
      hash: "b",
    });
    correlator.record({
      kind: "created",
      path: "C:\\vault\\new\\b.md",
      hash: "b",
    });
    advance(1000);
    expect(correlator.flush()).toEqual([
      {
        kind: "move",
        oldPath: "C:\\vault\\old",
        newPath: "C:\\vault\\new",
        isDirectory: true,
      },
    ]);
  });

  it("keeps unrelated pairs as individual file moves", () => {
    const { correlator, advance } = setup();
    correlator.record({
      kind: "deleted",
      path: "vault/old/a.md",
      hash: "a",
    });
    correlator.record({
      kind: "created",
      path: "vault/new/a.md",
      hash: "a",
    });
    correlator.record({
      kind: "deleted",
      path: "vault/other/b.md",
      hash: "b",
    });
    correlator.record({
      kind: "created",
      path: "elsewhere/b.md",
      hash: "b",
    });
    advance(1000);
    expect(correlator.flush()).toEqual([
      { kind: "move", oldPath: "vault/old/a.md", newPath: "vault/new/a.md" },
      { kind: "move", oldPath: "vault/other/b.md", newPath: "elsewhere/b.md" },
    ]);
  });
});
