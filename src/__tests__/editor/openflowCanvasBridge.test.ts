import {
  AgentRequestBroker,
  buildOpenflowCanvasCsp,
  buildOpenflowCanvasHtml,
  OFK_AGENT_REQUEST_TIMEOUT_MS,
} from "../../editor/openflowCanvasBridge";

describe("buildOpenflowCanvasHtml", () => {
  const html =
    '<html><head lang="en"><title>x</title></head><body></body></html>';

  it("injects base and CSP right after <head> and rewrites nothing else", () => {
    const out = buildOpenflowCanvasHtml(html, "vscode-webview://a/ofk", "CSP:");
    expect(out).toContain(
      '<head lang="en"><base href="vscode-webview://a/ofk/">',
    );
    expect(out).toContain('http-equiv="Content-Security-Policy"');
    expect(out.replace(/<base[^>]*><meta[^>]*>/, "")).toBe(html);
  });

  it("keeps an existing trailing slash and escapes the attribute", () => {
    const out = buildOpenflowCanvasHtml(html, 'x"/', "CSP:");
    expect(out).toContain('<base href="x&quot;/">');
  });

  it("wraps the library canvas in Flow chrome and adds the script nonce when asked", () => {
    const out = buildOpenflowCanvasHtml(
      '<html><head></head><body><div id="root"></div></body></html>',
      "vscode-webview://a/ofk",
      "CSP:",
      {
        nonce: "abc123",
        title: "Architecture",
        theme: "light",
      },
    );
    expect(out).toContain("'nonce-abc123'");
    expect(out).toContain('id="flow-ofk-topbar"');
    expect(out).toContain('id="flow-ofk-save"');
    expect(out).toContain('id="flow-ofk-dirty"');
    expect(out).toContain('data-state="clean">Saved</span>');
    expect(out).toContain("OFK_CANVAS_SAVE");
    expect(out).toContain('setStatus("error","Save failed")');
    expect(out).toContain("btn.disabled=busy");
    expect(out).not.toContain("Apply to note");
    expect(out).toContain("Architecture");
    expect(out).toContain("ui-button ui-button-primary ui-button-sm primary");
    expect(out).toContain('data-theme="light"');
    expect(out).toContain('window.dispatchEvent(new Event("pagehide"))');
    expect(out).toContain("--ofk-primary-bg:#155DFF");
    expect(out).toContain("--ofk-primary-fg:#FFFFFF");
    expect(out).toContain("'Inter'");
    expect(out).not.toContain("library UI unchanged");
    expect(out).not.toContain("OpenFlowKit canvas ·");
    expect(out).toContain('<div id="root"></div>');
  });

  it("shows Apply to note for fence/linked canvas sessions", () => {
    const out = buildOpenflowCanvasHtml(
      '<html><head></head><body><div id="root"></div></body></html>',
      "vscode-webview://a/ofk",
      "CSP:",
      {
        nonce: "abc123",
        title: "Architecture",
        theme: "light",
        showApply: true,
      },
    );
    expect(out).toContain("Apply to note");
    expect(out).toContain("OFK_CANVAS_APPLY_TO_NOTE");
  });

  it("treats the evening mode as dark chrome in the live theme listener", () => {
    const out = buildOpenflowCanvasHtml(
      html,
      "vscode-webview://a/ofk",
      "CSP:",
      { nonce: "n", title: "T", theme: "dark" },
    );
    expect(out).toContain('(next==="dark"||next==="evening")?"dark":"light"');
  });

  it("states the required CSP directives", () => {
    const csp = buildOpenflowCanvasCsp("CSP:");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src CSP: 'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src CSP: blob:");
    expect(csp).toContain("manifest-src CSP:");
  });
});

describe("AgentRequestBroker", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("resolves a request with the result carrying its id", async () => {
    const broker = new AgentRequestBroker();
    const post = jest.fn().mockResolvedValue(true);
    const pending = broker.request({ id: "r1" }, post);
    await Promise.resolve();
    expect(post).toHaveBeenCalledWith({ id: "r1" });
    expect(broker.resolve({ id: "other", ok: true })).toBe(false);
    expect(broker.resolve({ id: "r1", ok: true, output: 1 })).toBe(true);
    await expect(pending).resolves.toEqual({ id: "r1", ok: true, output: 1 });
  });

  it("times out after 30 seconds with ok:false", async () => {
    const broker = new AgentRequestBroker();
    const pending = broker.request(
      { id: "r2" },
      jest.fn().mockResolvedValue(true),
    );
    jest.advanceTimersByTime(OFK_AGENT_REQUEST_TIMEOUT_MS - 1);
    expect(broker.resolve({ id: "zz", ok: true })).toBe(false);
    jest.advanceTimersByTime(1);
    await expect(pending).resolves.toMatchObject({ id: "r2", ok: false });
    expect(broker.resolve({ id: "r2", ok: true })).toBe(false);
  });

  it("fails at once when the post is not delivered, and on failAll", async () => {
    const broker = new AgentRequestBroker();
    await expect(
      broker.request({ id: "r3" }, jest.fn().mockResolvedValue(false)),
    ).resolves.toMatchObject({ id: "r3", ok: false });
    const waiting = broker.request(
      { id: "r4" },
      jest.fn().mockResolvedValue(true),
    );
    await Promise.resolve();
    broker.failAll("closed");
    await expect(waiting).resolves.toEqual({
      id: "r4",
      ok: false,
      error: "closed",
    });
  });
});
