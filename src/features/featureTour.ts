/**
 * Feature tour command: downloads the public tour repo's `main` archive fresh
 * on every run, replaces the cache under global storage and opens it in a new
 * IDE window. When the download fails, the last successful download opens if
 * one exists; otherwise the user gets Retry and the repository link.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import JSZip from "jszip";
import * as vscode from "vscode";
import { startLongRunningOperation } from "../core/longRunningOperation";
import { captureStdout } from "../services/uvRuntime";
import { toErrorMessage } from "../shared/errorUtils";
import { showError } from "./notifications";

export const OPEN_FEATURE_TOUR_COMMAND = "flow.openFeatureTour";
export const FEATURE_TOUR_REPO = "kamransethi/flow-feature-tour";
export const FEATURE_TOUR_BRANCH = "main";
export const FEATURE_TOUR_REPO_URL = `https://github.com/${FEATURE_TOUR_REPO}`;
/** GitHub's archive URL first; `codeload` direct is the fallback host. */
export const FEATURE_TOUR_ARCHIVE_URLS = [
  `https://github.com/${FEATURE_TOUR_REPO}/archive/refs/heads/${FEATURE_TOUR_BRANCH}.zip`,
  `https://codeload.github.com/${FEATURE_TOUR_REPO}/zip/refs/heads/${FEATURE_TOUR_BRANCH}`,
];
export const FEATURE_TOUR_ARCHIVE_URL = FEATURE_TOUR_ARCHIVE_URLS[0];
export const FEATURE_TOUR_CACHE_NAME = "feature-tour";
export const FEATURE_TOUR_README = "README.md";
export const FEATURE_TOUR_OPEN_MARKER = ".flow-open-readme.json";
export const RETRY_ACTION = "Retry";
export const OPEN_REPOSITORY_ACTION = "Open repository";
export const FEATURE_TOUR_FETCH_TIMEOUT_MS = 60_000;
/** Share of a transport's budget kept back for the fallback host. */
const FEATURE_TOUR_FALLBACK_HOST_SHARE = 0.4;

export interface FeatureTourFetchResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type FeatureTourFetch = (
  url: string,
  signal: AbortSignal,
) => Promise<FeatureTourFetchResponse>;

/** One download stack: a label for the log and the function that fetches a URL. */
export interface FeatureTourTransport {
  label: string;
  download: (
    url: string,
    signal: AbortSignal,
    log: (line: string) => void,
    budgetMs: number,
  ) => Promise<Uint8Array>;
}

export interface FeatureTourDownloadOptions {
  /** Overall wall-clock deadline for all transports and hosts (default 60 s). */
  timeoutMs?: number;
  /** Progress lines for the operation log. */
  log?: (line: string) => void;
  /** Test seam: replaces the default transport ladder. */
  transports?: FeatureTourTransport[];
}

export interface OpenFeatureTourOptions {
  /** Test seam: replaces the network fetch used by the default download. */
  fetch?: FeatureTourFetch;
  /** Test seam: overrides the overall download deadline. */
  downloadTimeoutMs?: number;
  /** Test seam: replaces the default download. */
  fetchArchive?: (log: (line: string) => void) => Promise<Uint8Array>;
  /** Test seam: replaces `vscode.openFolder`. */
  openFolder?: (directory: string) => Promise<void>;
  /** Test seam: replaces the error toast that offers Retry / repo link. */
  fail?: (error: unknown) => Promise<string | undefined>;
}

const defaultFeatureTourFetch: FeatureTourFetch = (url, signal) =>
  fetch(url, { signal });

type FetchLike = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<FeatureTourFetchResponse>;

/**
 * VS Code replaces the extension host's global `fetch` with a proxy-aware
 * wrapper (`@vscode/proxy-agent`) that first asks the window to resolve the
 * proxy and then dials through undici. That path can stall without settling,
 * so prefer the plain Node fetch VS Code saved before patching. Absent outside
 * VS Code, or in VS Code builds without the patch.
 */
function vscodeOriginalFetch(): FetchLike | undefined {
  const scope = globalThis as typeof globalThis & {
    __vscodeOriginalFetch?: FetchLike;
  };
  const original = scope.__vscodeOriginalFetch;
  return typeof original === "function" && original !== globalThis.fetch
    ? original
    : undefined;
}

function formatTimeout(timeoutMs: number): string {
  return timeoutMs < 1000
    ? `${timeoutMs} ms`
    : `${Math.round(timeoutMs / 1000)} s`;
}

/**
 * Run `task` with a hard wall-clock deadline. The abort signal cancels the
 * request, and the deadline also rejects on its own: VS Code's patched
 * extension-host fetch can stall without ever settling or honouring the
 * signal, which used to leave the command waiting forever.
 */
async function withDeadline<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Timed out after ${formatTimeout(timeoutMs)}`));
    }, timeoutMs);
  });
  const running = task(controller.signal);
  // A deadline win leaves `running` to reject later; ignore it there.
  running.catch(() => undefined);
  try {
    return await Promise.race([running, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function describeError(error: unknown): string {
  const message = toErrorMessage(error);
  const cause =
    error instanceof Error
      ? (error as Error & { cause?: { code?: string } }).cause
      : undefined;
  return cause?.code && !message.includes(cause.code)
    ? `${message} [${cause.code}]`
    : message;
}

async function downloadViaFetch(
  fetchImpl: FeatureTourFetch,
  url: string,
  signal: AbortSignal,
  log: (line: string) => void,
): Promise<Uint8Array> {
  const response = await fetchImpl(url, signal);
  if (!response.ok) {
    const status = [response.status, response.statusText]
      .filter(Boolean)
      .join(" ");
    throw new Error(`GitHub returned ${status || "an error"}`);
  }
  log(
    `Connected to ${new URL(url).host} (HTTP ${response.status}); reading the archive…`,
  );
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0) {
    throw new Error("The tour download was empty");
  }
  return bytes;
}

/**
 * Last-resort transport: the OS `curl` binary (shipped with Windows 10+ and
 * macOS) downloads to a temp file outside every VS Code / Node network patch.
 */
async function downloadViaCurl(
  url: string,
  signal: AbortSignal,
  _log: (line: string) => void,
  budgetMs: number,
): Promise<Uint8Array> {
  if (signal.aborted) throw new Error("Aborted");
  const destination = path.join(
    os.tmpdir(),
    `flow-feature-tour-${process.pid}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.zip`,
  );
  const seconds = Math.max(budgetMs / 1000, 0.5).toFixed(1);
  try {
    const result = await captureStdout(
      "curl",
      [
        "-fsSL",
        "--connect-timeout",
        seconds,
        "--max-time",
        seconds,
        "-o",
        destination,
        url,
      ],
      { timeoutMs: budgetMs + 1000 },
    );
    if (result.timedOut) {
      throw new Error(`Timed out after ${formatTimeout(budgetMs)}`);
    }
    if (result.code !== 0) {
      const detail =
        result.stderr.trim().split(/\r?\n/).pop() || `exit code ${result.code}`;
      throw new Error(`curl failed: ${detail}`);
    }
    const bytes = new Uint8Array(await fs.promises.readFile(destination));
    if (bytes.length === 0) {
      throw new Error("The tour download was empty");
    }
    return bytes;
  } finally {
    await fs.promises.rm(destination, { force: true }).catch(() => undefined);
  }
}

function fetchTransport(
  label: string,
  fetchImpl: FeatureTourFetch,
): FeatureTourTransport {
  return {
    label,
    download: (url, signal, log) =>
      downloadViaFetch(fetchImpl, url, signal, log),
  };
}

/**
 * Default transport ladder. VS Code's patched fetch and Node's own fetch can
 * each stall in a given window, so try the unpatched Node fetch first (when
 * VS Code exposes it), then the proxy-aware global fetch, then OS curl. Each
 * transport gets an equal share of the overall deadline.
 */
function defaultTransports(): FeatureTourTransport[] {
  const transports: FeatureTourTransport[] = [];
  const original = vscodeOriginalFetch();
  if (original) {
    transports.push(
      fetchTransport("Node fetch", (url, signal) => original(url, { signal })),
    );
  }
  transports.push(fetchTransport("VS Code fetch", defaultFeatureTourFetch));
  transports.push({ label: "curl", download: downloadViaCurl });
  return transports;
}

/**
 * Download the tour's `main` archive: each transport tries the GitHub archive
 * URL and falls back to codeload, all inside one wall-clock deadline.
 */
export async function downloadFeatureTourArchive(
  fetchImpl?: FeatureTourFetch,
  options: FeatureTourDownloadOptions = {},
): Promise<Uint8Array> {
  const timeoutMs = options.timeoutMs ?? FEATURE_TOUR_FETCH_TIMEOUT_MS;
  const log = options.log ?? (() => undefined);
  const transports = fetchImpl
    ? [fetchTransport("fetch", fetchImpl)]
    : (options.transports ?? defaultTransports());
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  for (let t = 0; t < transports.length; t++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const { label, download } = transports[t];
    const tierBudget = Math.max(
      Math.ceil(remaining / (transports.length - t)),
      1,
    );
    const tierDeadline = Math.min(deadline, Date.now() + tierBudget);
    for (let i = 0; i < FEATURE_TOUR_ARCHIVE_URLS.length; i++) {
      const left = tierDeadline - Date.now();
      if (left <= 0) break;
      const isLastUrl = i === FEATURE_TOUR_ARCHIVE_URLS.length - 1;
      const budget = isLastUrl
        ? left
        : Math.max(
            Math.floor(left * (1 - FEATURE_TOUR_FALLBACK_HOST_SHARE)),
            1,
          );
      const url = FEATURE_TOUR_ARCHIVE_URLS[i];
      const host = new URL(url).host;
      log(`Downloading the feature tour from ${host} (${label})…`);
      try {
        const bytes = await withDeadline(
          (signal) => download(url, signal, log, budget),
          budget,
        );
        log(
          `Downloaded ${(bytes.length / (1024 * 1024)).toFixed(1)} MB from ${host} (${label})`,
        );
        return bytes;
      } catch (error) {
        lastError = error;
        log(`✗ ${host}: ${label}: ${describeError(error)}`);
      }
    }
  }
  throw lastError ?? new Error(`Timed out after ${formatTimeout(timeoutMs)}`);
}

function unsafeEntryError(name: string): Error {
  return new Error(`Unsafe path in tour archive: ${name}`);
}

/**
 * Absolute destination for one archive entry under `rootDir`. Throws when the
 * entry is absolute, uses backslashes or would land outside `rootDir`.
 */
export function resolveFeatureTourEntry(
  entryName: string,
  stripRoot: boolean,
  rootDir: string,
): string {
  if (entryName.includes("\\") || entryName.startsWith("/")) {
    throw unsafeEntryError(entryName);
  }
  const relative = stripRoot
    ? entryName.slice(entryName.indexOf("/") + 1)
    : entryName;
  const normalized = path.posix.normalize(relative);
  if (
    !normalized ||
    normalized === "." ||
    normalized.startsWith("..") ||
    path.posix.isAbsolute(normalized)
  ) {
    throw unsafeEntryError(entryName);
  }
  const root = path.resolve(rootDir);
  const destination = path.resolve(root, ...normalized.split("/"));
  if (destination !== root && !destination.startsWith(root + path.sep)) {
    throw unsafeEntryError(entryName);
  }
  return destination;
}

/**
 * Extract a GitHub zip into `targetDir`. The single top-level archive folder
 * is stripped, and entries that would land outside `targetDir` are rejected
 * before anything is written.
 */
export async function extractFeatureTourArchive(
  archive: Uint8Array,
  targetDir: string,
): Promise<void> {
  const zip = await JSZip.loadAsync(archive);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length === 0) {
    throw new Error("The tour archive is empty");
  }
  const roots = new Set(entries.map((entry) => entry.name.split("/")[0]));
  const stripRoot =
    roots.size === 1 && entries.every((entry) => entry.name.includes("/"));
  // Validate every entry before anything is written, so a rejected archive
  // never leaves a partial extraction behind.
  const planned = entries.map((entry) => ({
    entry,
    destination: resolveFeatureTourEntry(entry.name, stripRoot, targetDir),
  }));
  for (const { entry, destination } of planned) {
    await fs.promises.mkdir(path.dirname(destination), { recursive: true });
    const data = await entry.async("uint8array");
    await fs.promises.writeFile(destination, data);
  }
}

/**
 * Extract `archive` into a staging folder beside `destDir`, swap it into
 * place, and keep the previous copy if anything fails.
 */
export async function replaceFeatureTourCache(
  archive: Uint8Array,
  destDir: string,
): Promise<void> {
  const parent = path.dirname(destDir);
  await fs.promises.mkdir(parent, { recursive: true });
  const staging = await fs.promises.mkdtemp(
    path.join(parent, `.${FEATURE_TOUR_CACHE_NAME}-staging-`),
  );
  let backup: string | null = null;
  try {
    await extractFeatureTourArchive(archive, staging);
    if (fs.existsSync(destDir)) {
      backup = `${destDir}.previous-${process.pid}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
      await fs.promises.rename(destDir, backup);
    }
    try {
      await fs.promises.rename(staging, destDir);
    } catch (error) {
      if (backup) {
        await fs.promises.rename(backup, destDir).catch(() => undefined);
        backup = null;
      }
      throw error;
    }
    if (backup) {
      await fs.promises
        .rm(backup, { recursive: true, force: true })
        .catch(() => undefined);
    }
  } catch (error) {
    await fs.promises
      .rm(staging, { recursive: true, force: true })
      .catch(() => undefined);
    if (backup && !fs.existsSync(destDir)) {
      await fs.promises.rename(backup, destDir).catch(() => undefined);
    }
    throw error;
  }
}

/** Folder under extension global storage holding the downloaded tour. */
export function featureTourCacheDir(context: vscode.ExtensionContext): string {
  return path.join(context.globalStorageUri.fsPath, FEATURE_TOUR_CACHE_NAME);
}

/** True when a previous successful download exists at `dir`. */
export function hasCachedFeatureTour(dir: string): boolean {
  try {
    return (
      fs.existsSync(path.join(dir, FEATURE_TOUR_README)) &&
      fs.statSync(dir).isDirectory()
    );
  } catch {
    return false;
  }
}

function openMarkerPath(dir: string): string {
  return path.join(dir, FEATURE_TOUR_OPEN_MARKER);
}

/** Write the pending-open marker after the cache is in place, before openFolder. */
async function markReadmePendingOpen(cacheDir: string): Promise<void> {
  const content = JSON.stringify({
    file: FEATURE_TOUR_README,
    token: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  });
  try {
    await fs.promises.writeFile(openMarkerPath(cacheDir), content);
  } catch {
    // Marker is advisory; the folder still opens if it cannot be written.
  }
}

/** True when the current window's workspace folder is the feature-tour cache. */
function isFeatureTourWorkspace(
  context: vscode.ExtensionContext,
  folders = vscode.workspace.workspaceFolders,
): boolean {
  const cacheDir = path.resolve(featureTourCacheDir(context));
  const normalize = (value: string) =>
    process.platform === "win32" ? value.toLowerCase() : value;
  return (folders ?? []).some(
    (folder) =>
      normalize(path.resolve(folder.uri.fsPath)) === normalize(cacheDir),
  );
}

function openInFlowEditor(uri: vscode.Uri): Thenable<unknown> {
  return vscode.commands.executeCommand("vscode.openWith", uri, "flow.editor");
}

async function openTourReadme(
  cacheDir: string,
  openReadme: (uri: vscode.Uri) => Thenable<unknown>,
): Promise<boolean> {
  const readme = path.join(cacheDir, FEATURE_TOUR_README);
  if (!fs.existsSync(readme)) return false;
  try {
    await openReadme(vscode.Uri.file(readme));
    return true;
  } catch {
    return false;
  }
}

/**
 * Consume the pending-open marker in the tour window and open README.md in
 * the Flow editor. Guarded to the tour cache workspace so a stray marker in
 * another folder never steals focus.
 */
export async function consumeFeatureTourOpenMarker(
  context: vscode.ExtensionContext,
  options: { openReadme?: (uri: vscode.Uri) => Thenable<unknown> } = {},
): Promise<boolean> {
  if (!isFeatureTourWorkspace(context)) return false;
  const cacheDir = featureTourCacheDir(context);
  const marker = openMarkerPath(cacheDir);
  if (!fs.existsSync(marker)) return false;
  await fs.promises.rm(marker, { force: true }).catch(() => undefined);
  return openTourReadme(cacheDir, options.openReadme ?? openInFlowEditor);
}

/** How long an existing tour window leaves the marker for a new tour window. */
const FEATURE_TOUR_MARKER_GRACE_MS = 1_500;

/**
 * Activate-time consume plus a marker watcher for an already-open tour window.
 * The watcher only acts after the workspace guard passes and cleans the marker
 * up after a short grace period so a newly opened window can still consume it.
 */
export function registerFeatureTourOpenMarker(
  context: vscode.ExtensionContext,
): void {
  const cacheDir = featureTourCacheDir(context);
  const marker = openMarkerPath(cacheDir);
  let watcher: vscode.FileSystemWatcher | undefined;
  let lastHandled = "";
  let chain: Promise<unknown> = Promise.resolve();

  const enqueue = (task: () => Promise<unknown>): void => {
    chain = chain.then(task, task).catch(() => undefined);
  };

  const removeIfUnchanged = async (content: string): Promise<void> => {
    try {
      if ((await fs.promises.readFile(marker, "utf8")) === content) {
        await fs.promises.rm(marker, { force: true });
      }
    } catch {
      // Marker was already consumed or removed.
    }
  };

  const onMarkerChanged = async (): Promise<void> => {
    if (!isFeatureTourWorkspace(context)) return;
    let content: string;
    try {
      content = await fs.promises.readFile(marker, "utf8");
    } catch {
      return;
    }
    if (content === lastHandled) return;
    lastHandled = content;
    if (!(await openTourReadme(cacheDir, openInFlowEditor))) {
      await removeIfUnchanged(content);
      return;
    }
    const timer = setTimeout(() => {
      void removeIfUnchanged(content);
    }, FEATURE_TOUR_MARKER_GRACE_MS);
    timer.unref?.();
  };

  const ensureWatcher = (): void => {
    if (!isFeatureTourWorkspace(context)) return;
    if (!watcher) {
      // Watch from the stable global-storage parent: the cache folder itself
      // is replaced on every fresh invocation, which detaches a watcher based
      // inside it.
      watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(
          vscode.Uri.file(path.dirname(cacheDir)),
          `${FEATURE_TOUR_CACHE_NAME}/${FEATURE_TOUR_OPEN_MARKER}`,
        ),
      );
      context.subscriptions.push(
        watcher,
        watcher.onDidCreate(() => enqueue(onMarkerChanged)),
        watcher.onDidChange(() => enqueue(onMarkerChanged)),
      );
    }
    enqueue(() => consumeFeatureTourOpenMarker(context));
  };

  ensureWatcher();
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(ensureWatcher),
  );
}

async function openTourFolder(directory: string): Promise<void> {
  await vscode.commands.executeCommand(
    "vscode.openFolder",
    vscode.Uri.file(directory),
    { forceNewWindow: true },
  );
}

export async function openFeatureTour(
  context: vscode.ExtensionContext,
  options: OpenFeatureTourOptions = {},
): Promise<void> {
  const cacheDir = featureTourCacheDir(context);
  const fetchArchive =
    options.fetchArchive ??
    ((log: (line: string) => void) =>
      downloadFeatureTourArchive(options.fetch, {
        timeoutMs: options.downloadTimeoutMs,
        log,
      }));
  const openFolder = options.openFolder ?? openTourFolder;
  const fail =
    options.fail ??
    ((error: unknown) =>
      showError(
        error,
        "Could not download the feature tour",
        RETRY_ACTION,
        OPEN_REPOSITORY_ACTION,
      ));

  for (;;) {
    const operation = startLongRunningOperation({
      title: "Open feature tour",
      statusMessage: "Downloading the feature tour…",
      scope: "feature-tour",
    });

    try {
      operation.report("Downloading the feature tour…", { log: false });
      const archive = await fetchArchive((line) => operation.log(line));
      operation.report("Extracting the feature tour…");
      await replaceFeatureTourCache(archive, cacheDir);
      await markReadmePendingOpen(cacheDir);
    } catch (error) {
      operation.log(`✗ ${toErrorMessage(error)}`);
      operation.dispose();
      if (hasCachedFeatureTour(cacheDir)) {
        try {
          await markReadmePendingOpen(cacheDir);
          await openFolder(cacheDir);
          return;
        } catch (openError) {
          await showError(openError, "Could not open the feature tour");
          return;
        }
      }
      const choice = await fail(error);
      if (choice === RETRY_ACTION) continue;
      if (choice === OPEN_REPOSITORY_ACTION) {
        await vscode.env.openExternal(vscode.Uri.parse(FEATURE_TOUR_REPO_URL));
      }
      return;
    }

    operation.report("Opening the feature tour…");
    operation.dispose();
    try {
      await openFolder(cacheDir);
    } catch (error) {
      await showError(error, "Could not open the feature tour");
    }
    return;
  }
}

export function registerFeatureTourCommand(
  context: vscode.ExtensionContext,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_FEATURE_TOUR_COMMAND, () =>
      openFeatureTour(context),
    ),
  );
}
