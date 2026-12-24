/**
 * Tests for the Link health document feed (spec 125, ADR 0017): each open
 * Flow editor receives LINK_HEALTH_DOCUMENT_REPORT with only the issues of
 * its own document, after every store change and when it becomes ready.
 */
import * as path from "path";
import * as vscode from "vscode";
import {
  documentReportFor,
  registerLinkHealthDocumentFeed,
  type LinkHealthDocumentFeedDeps,
} from "../../../../features/flow/linkGuardian/linkHealthDocumentFeed";
import {
  LinkHealthStore,
  type LinkHealthDeps,
} from "../../../../features/flow/linkGuardian/linkHealthStore";
import type { LinkHealth } from "../../../../core/graph/linkHealth";
import type { ReadyWebview } from "../../../../core/activeWebview";
import {
  clearWebviewReady,
  markWebviewReady,
} from "../../../../core/activeWebview";
import { MessageType } from "../../../../shared/messageTypes";
import * as logger from "../../../../core/logger";

const WS = path.resolve("/ws");

let health: LinkHealth;

function makeStore(): LinkHealthStore {
  const deps: LinkHealthDeps = {
    workspacePaths: () => [WS],
    getDb: () => ({
      getLinkHealth: () => health,
      getAllDocuments: () => [],
      getDocumentBody: () => undefined,
    }),
    onIndexChange: () => ({ dispose: () => undefined }),
    reindexFile: async () => undefined,
    findFilesNamed: async () => [],
    readFile: () => null,
  };
  return new LinkHealthStore(deps);
}

function webview(): vscode.Webview & { postMessage: jest.Mock } {
  return {
    postMessage: jest.fn(async () => true),
  } as unknown as vscode.Webview & { postMessage: jest.Mock };
}

function entry(rel: string, wv: vscode.Webview): ReadyWebview {
  return { uri: vscode.Uri.file(path.join(WS, rel)), webview: wv };
}

beforeEach(() => {
  health = {
    broken: [
      {
        from: "a.md",
        target: "./gone.md",
        line: 3,
        text: "see [x](./gone.md)",
        linkType: "markdown",
        reason: "missing-file",
      },
      {
        from: "notes/b.md",
        target: "nowhere",
        line: 1,
        text: "[[nowhere]]",
        linkType: "wikilink",
        reason: "unresolved-wikilink",
      },
    ],
    ambiguous: [
      {
        from: "a.md",
        target: "readme",
        line: 5,
        text: "[[readme]]",
        candidates: ["readme.md", "x/readme.md"],
        chosen: "readme.md",
      },
    ],
  };
});

describe("documentReportFor", () => {
  it("keeps only the issues whose source is the document", () => {
    const store = makeStore();
    store.refresh();

    expect(documentReportFor(store.allIssues, path.join(WS, "a.md"))).toEqual({
      entries: [
        {
          sourcePath: "a.md",
          rawTarget: "./gone.md",
          lineNumber: 3,
          context: "see [x](./gone.md)",
          linkType: "markdown",
          reason: "missing-file",
        },
      ],
      ambiguous: [
        {
          sourcePath: "a.md",
          rawTarget: "readme",
          lineNumber: 5,
          candidates: ["readme.md", "x/readme.md"],
        },
      ],
    });
    expect(documentReportFor(store.allIssues, path.join(WS, "c.md"))).toEqual({
      entries: [],
      ambiguous: [],
    });
  });

  it("matches paths case-insensitively on macOS and Windows", () => {
    const store = makeStore();
    store.refresh();
    const report = documentReportFor(
      store.allIssues,
      path.join(WS, "NOTES", "B.md"),
    );
    const insensitive =
      process.platform === "darwin" || process.platform === "win32";
    expect(report.entries).toHaveLength(insensitive ? 1 : 0);
  });
});

describe("registerLinkHealthDocumentFeed", () => {
  function setup() {
    const store = makeStore();
    const a = webview();
    const b = webview();
    const open: ReadyWebview[] = [entry("a.md", a), entry("notes/b.md", b)];
    let readyListener: ((e: ReadyWebview) => void) | undefined;
    const deps: LinkHealthDocumentFeedDeps = {
      listWebviews: () => open,
      onWebviewReady: (listener) => {
        readyListener = listener;
        return { dispose: () => (readyListener = undefined) };
      },
      post: (wv, payload) =>
        wv.postMessage({
          type: MessageType.LINK_HEALTH_DOCUMENT_REPORT,
          ...payload,
        }),
    };
    const feed = registerLinkHealthDocumentFeed(store, deps);
    a.postMessage.mockClear();
    b.postMessage.mockClear();
    return {
      store,
      a,
      b,
      feed,
      ready: (e: ReadyWebview) => readyListener?.(e),
    };
  }

  it("sends each open editor only its own issues when the store changes", () => {
    const { store, a, b } = setup();

    store.refresh();

    expect(a.postMessage).toHaveBeenCalledTimes(1);
    const toA = a.postMessage.mock.calls[0][0];
    expect(toA.type).toBe(MessageType.LINK_HEALTH_DOCUMENT_REPORT);
    expect(toA.entries.map((e: { rawTarget: string }) => e.rawTarget)).toEqual([
      "./gone.md",
    ]);
    expect(toA.ambiguous).toHaveLength(1);

    const toB = b.postMessage.mock.calls[0][0];
    expect(toB.entries.map((e: { rawTarget: string }) => e.rawTarget)).toEqual([
      "nowhere",
    ]);
    expect(toB.ambiguous).toEqual([]);
  });

  it("does not resend an unchanged report, but sends when it changes", () => {
    const { store, a, b } = setup();
    store.refresh();
    store.refresh();
    expect(a.postMessage).toHaveBeenCalledTimes(1);

    health.broken = health.broken.filter((x) => x.from !== "a.md");
    store.refresh();

    expect(a.postMessage).toHaveBeenCalledTimes(2);
    expect(a.postMessage.mock.calls[1][0].entries).toEqual([]);
    expect(b.postMessage).toHaveBeenCalledTimes(1);
  });

  it("sends the initial report when an editor becomes ready", () => {
    const { store, ready } = setup();
    store.refresh();
    const fresh = webview();

    ready(entry("notes/b.md", fresh));

    expect(fresh.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.LINK_HEALTH_DOCUMENT_REPORT,
        entries: [expect.objectContaining({ rawTarget: "nowhere" })],
      }),
    );
  });

  it("logs a warning when a post fails", async () => {
    const warn = jest.spyOn(logger, "logWarn").mockImplementation(() => {});
    const { store, a } = setup();
    a.postMessage.mockRejectedValueOnce(new Error("disposed"));

    store.refresh();
    await Promise.resolve();
    await Promise.resolve();

    expect(warn).toHaveBeenCalledWith(
      "linkHealth",
      expect.stringContaining("disposed"),
    );
    warn.mockRestore();
  });

  it("stops sending once disposed", () => {
    const { store, a, feed } = setup();
    feed.dispose();
    store.refresh();
    expect(a.postMessage).not.toHaveBeenCalled();
  });

  it("uses the editors marked ready by default", () => {
    const store = makeStore();
    store.refresh();
    const feed = registerLinkHealthDocumentFeed(store);
    const wv = webview();
    const uri = vscode.Uri.file(path.join(WS, "a.md"));

    markWebviewReady(uri, wv);

    expect(wv.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.LINK_HEALTH_DOCUMENT_REPORT,
        entries: [expect.objectContaining({ rawTarget: "./gone.md" })],
      }),
    );
    clearWebviewReady(uri);
    feed.dispose();
  });
});

describe("document report and the ignore list (spec 155)", () => {
  it("adds ignored: { pattern } only for an ignored note and omits the key otherwise", () => {
    const plain = documentReportFor([], path.join(WS, "a.md"));
    expect("ignored" in plain).toBe(false);
    const ignored = documentReportFor([], path.join(WS, "a.md"), {
      pattern: "docs/site/",
    });
    expect(ignored).toEqual({
      entries: [],
      ambiguous: [],
      ignored: { pattern: "docs/site/" },
    });
  });

  it("re-sends when the matching pattern changes even though the issues do not", () => {
    let pattern: string | undefined = "docs/site/";
    const wv = webview();
    const deps: LinkHealthDocumentFeedDeps = {
      listWebviews: () => [entry("a.md", wv)],
      onWebviewReady: () => ({ dispose: () => undefined }),
      post: (target, payload) =>
        target.postMessage({ payload }) as Thenable<boolean>,
      ignoreFor: () => (pattern ? { pattern } : undefined),
    };
    const store = makeStore();
    store.refresh();
    const feed = registerLinkHealthDocumentFeed(store, deps);
    expect(wv.postMessage).toHaveBeenCalledTimes(1);
    store.refresh();
    expect(wv.postMessage).toHaveBeenCalledTimes(1);
    pattern = "*.md";
    store.refresh();
    expect(wv.postMessage).toHaveBeenCalledTimes(2);
    pattern = undefined;
    store.refresh();
    expect(wv.postMessage).toHaveBeenCalledTimes(3);
    const last = wv.postMessage.mock.calls[2][0] as {
      payload: Record<string, unknown>;
    };
    expect("ignored" in last.payload).toBe(false);
    feed.dispose();
  });
});
