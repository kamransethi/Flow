/**
 * gitIgnore: the uncached check runs asynchronously through captureStdout
 * (never spawnSync, which blocked the extension host) and is cached.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import {
  isPathGitIgnored,
  prefetchGitIgnored,
  clearGitIgnoreCache,
} from "../../../features/flow/gitIgnore";
import { captureStdout } from "../../../services/uvRuntime";

jest.mock("../../../services/uvRuntime", () => ({
  captureStdout: jest.fn(),
}));

jest.mock("child_process", () => ({ spawnSync: jest.fn() }));

const spawnSyncMock = spawnSync as unknown as jest.Mock;
const capture = captureStdout as jest.Mock;

function result(code: number, stdout = "") {
  return { code, stdout, stderr: "", timedOut: false };
}

describe("gitIgnore", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "gitignore-"));
    fs.mkdirSync(path.join(root, ".git"));
    clearGitIgnoreCache();
    capture.mockReset();
    spawnSyncMock.mockClear();
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("checks asynchronously without spawnSync and caches the result", async () => {
    capture.mockResolvedValue(result(0, "a.md\n"));
    const file = path.join(root, "a.md");
    expect(await isPathGitIgnored(root, file)).toBe(true);
    expect(await isPathGitIgnored(root, file)).toBe(true);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(spawnSyncMock).not.toHaveBeenCalled();
  });

  it("treats exit code 1 as not ignored", async () => {
    capture.mockResolvedValue(result(1));
    expect(await isPathGitIgnored(root, path.join(root, "b.md"))).toBe(false);
  });

  it("re-checks a path after .gitignore changes", async () => {
    const file = path.join(root, "new.md");
    capture.mockResolvedValueOnce(result(1));
    expect(await isPathGitIgnored(root, file)).toBe(false);
    expect(capture).toHaveBeenCalledTimes(1);

    fs.writeFileSync(path.join(root, ".gitignore"), "new.md\n");
    capture.mockResolvedValueOnce(result(0, "new.md\n"));
    expect(await isPathGitIgnored(root, file)).toBe(true);
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("prefetch uses one batched process and warms the cache", async () => {
    capture.mockResolvedValue(result(0, "x.md\n"));
    const x = path.join(root, "x.md");
    const y = path.join(root, "y.md");
    await prefetchGitIgnored([x, y]);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(await isPathGitIgnored(root, x)).toBe(true);
    expect(await isPathGitIgnored(root, y)).toBe(false);
    expect(capture).toHaveBeenCalledTimes(1);
  });
});
