import { createBlankEditorRecovery } from "../../../webview/core/blankEditorRecovery";

function setup(cooldownMs?: number) {
  let t = 1000;
  const r = createBlankEditorRecovery({ now: () => t, cooldownMs });
  return {
    r,
    advance: (ms: number) => {
      t += ms;
    },
  };
}
const blank = { visible: true, editorCreated: true, domBlank: true };

describe("blankEditorRecovery", () => {
  it("resyncs when visible, created and blank", () => {
    const { r } = setup();
    r.noteUpdateReceived();
    expect(r.shouldResync(blank)).toBe(true);
  });

  it("treats the initial READY as in flight: no resync before its UPDATE", () => {
    const { r, advance } = setup(5000);
    advance(1000);
    expect(r.shouldResync({ ...blank, editorCreated: false })).toBe(false);
  });

  it("recovers a tab whose first UPDATE never arrived, after the cooldown", () => {
    const { r, advance } = setup(5000);
    advance(5000);
    expect(r.shouldResync({ ...blank, editorCreated: false })).toBe(true);
  });

  it("never resyncs while a received first UPDATE awaits parsing", () => {
    const { r, advance } = setup(5000);
    r.noteUpdateReceived();
    advance(10000);
    expect(r.shouldResync({ ...blank, editorCreated: false })).toBe(false);
  });

  it("does not resync when hidden or not blank", () => {
    const { r } = setup();
    expect(r.shouldResync({ ...blank, visible: false })).toBe(false);
    expect(r.shouldResync({ ...blank, domBlank: false })).toBe(false);
  });

  it("allows only one resync in flight until an UPDATE arrives", () => {
    const { r, advance } = setup();
    r.noteUpdateReceived();
    r.noteRequested();
    advance(1000);
    expect(r.shouldResync(blank)).toBe(false);
    r.noteUpdateReceived();
    expect(r.shouldResync(blank)).toBe(true);
  });

  it("allows another resync after the cooldown", () => {
    const { r, advance } = setup(5000);
    r.noteRequested();
    advance(4999);
    expect(r.shouldResync(blank)).toBe(false);
    advance(1);
    expect(r.shouldResync(blank)).toBe(true);
  });
});
