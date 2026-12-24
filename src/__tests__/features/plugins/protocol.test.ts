import {
  parseProtocolLine,
  isProtocolLine,
  PLUGIN_PROTOCOL_SENTINEL,
} from "../../../features/plugins/protocol";

function sentinel(obj: unknown): string {
  return PLUGIN_PROTOCOL_SENTINEL + JSON.stringify(obj);
}

describe("parseProtocolLine — progress", () => {
  it("parses a valid progress message", () => {
    const msg = parseProtocolLine(
      sentinel({ type: "progress", message: "Extracting…" }),
    );
    expect(msg).toEqual({ type: "progress", message: "Extracting…" });
  });

  it("keeps a numeric increment when present", () => {
    const msg = parseProtocolLine(
      sentinel({ type: "progress", message: "Half way", increment: 50 }),
    );
    expect(msg).toEqual({
      type: "progress",
      message: "Half way",
      increment: 50,
    });
  });

  it("rejects a progress message with no message string", () => {
    expect(parseProtocolLine(sentinel({ type: "progress" }))).toBeNull();
  });
});

describe("parseProtocolLine — result", () => {
  it("parses a success result with actions", () => {
    const msg = parseProtocolLine(
      sentinel({
        type: "result",
        status: "success",
        message: "Converted",
        actions: [{ label: "Open", kind: "openFile", target: "/tmp/out.md" }],
      }),
    );
    expect(msg).toEqual({
      type: "result",
      status: "success",
      message: "Converted",
      actions: [{ label: "Open", kind: "openFile", target: "/tmp/out.md" }],
    });
  });

  it("drops invalid actions but keeps valid ones", () => {
    const msg = parseProtocolLine(
      sentinel({
        type: "result",
        status: "success",
        actions: [
          { label: "Bad", kind: "nope", target: "/x" },
          { label: "", kind: "openFile", target: "/x" },
          { label: "Good", kind: "revealInExplorer", target: "/tmp/out.md" },
        ],
      }),
    );
    expect(msg).toEqual({
      type: "result",
      status: "success",
      actions: [
        { label: "Good", kind: "revealInExplorer", target: "/tmp/out.md" },
      ],
    });
  });

  it("omits the actions field entirely when none are valid", () => {
    const msg = parseProtocolLine(
      sentinel({
        type: "result",
        status: "error",
        detail: "boom",
        actions: [{ label: "x", kind: "unknown", target: "y" }],
      }),
    );
    expect(msg).toEqual({ type: "result", status: "error", detail: "boom" });
  });

  it("rejects an unknown status", () => {
    expect(
      parseProtocolLine(sentinel({ type: "result", status: "kaput" })),
    ).toBeNull();
  });
});

describe("parseProtocolLine — non-protocol / malformed", () => {
  it("returns null for a plain log line", () => {
    expect(parseProtocolLine("Converting file 1 of 3")).toBeNull();
    expect(isProtocolLine("Converting file 1 of 3")).toBe(false);
  });

  it("returns null for a sentinel line with malformed JSON", () => {
    expect(
      parseProtocolLine(PLUGIN_PROTOCOL_SENTINEL + "{not json"),
    ).toBeNull();
  });

  it("returns null for a sentinel line with an unknown type", () => {
    expect(parseProtocolLine(sentinel({ type: "banana" }))).toBeNull();
  });

  it("isProtocolLine is true for any sentinel-prefixed line", () => {
    expect(isProtocolLine(PLUGIN_PROTOCOL_SENTINEL + "{}")).toBe(true);
  });
});
