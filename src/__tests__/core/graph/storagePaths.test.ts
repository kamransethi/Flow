/**
 * Spec 105 (webview-architecture-consolidation) User Story 5:
 * `readJsonCacheFile`/`writeJsonCacheFile` are the single generic
 * implementation replacing the near-identical `readCacheFile`/
 * `writeCacheFile` pairs that used to be duplicated in
 * `jiraCacheHandler.ts` and `confluenceDownloadCache.ts`.
 */
import * as fsPromises from "fs/promises";
import * as path from "path";
import {
  readJsonCacheFile,
  writeJsonCacheFile,
  getGlobalStorageRoot,
} from "../../../core/graph/storagePaths";

jest.mock("fs/promises");

beforeEach(() => jest.clearAllMocks());

describe("readJsonCacheFile", () => {
  it("returns the empty shape when the file is missing", async () => {
    (fsPromises.readFile as jest.Mock).mockRejectedValue(new Error("ENOENT"));

    const result = await readJsonCacheFile("missing.json", { foo: "empty" });

    expect(result).toEqual({ foo: "empty" });
  });

  it("returns the empty shape when the file contains corrupt JSON", async () => {
    (fsPromises.readFile as jest.Mock).mockResolvedValue("not json{{{");

    const result = await readJsonCacheFile("corrupt.json", { foo: "empty" });

    expect(result).toEqual({ foo: "empty" });
  });

  it("returns the parsed value on a successful round-trip", async () => {
    (fsPromises.readFile as jest.Mock).mockResolvedValue(
      JSON.stringify({ foo: "bar" }),
    );

    const result = await readJsonCacheFile("valid.json", { foo: "empty" });

    expect(result).toEqual({ foo: "bar" });
  });

  it("returns the empty shape when isValid rejects the parsed shape", async () => {
    (fsPromises.readFile as jest.Mock).mockResolvedValue(
      JSON.stringify({ wrongShape: true }),
    );

    const result = await readJsonCacheFile(
      "wrong-shape.json",
      { foo: "empty" },
      (parsed) => typeof (parsed as { foo?: unknown }).foo === "string",
    );

    expect(result).toEqual({ foo: "empty" });
  });

  it("reads from a path under getGlobalStorageRoot()", async () => {
    (fsPromises.readFile as jest.Mock).mockResolvedValue(
      JSON.stringify({ foo: "bar" }),
    );

    await readJsonCacheFile("some-cache.json", { foo: "empty" });

    expect(fsPromises.readFile).toHaveBeenCalledWith(
      path.join(getGlobalStorageRoot(), "some-cache.json"),
      "utf8",
    );
  });
});

describe("writeJsonCacheFile", () => {
  it("creates the storage root directory and writes the JSON file", async () => {
    (fsPromises.mkdir as jest.Mock).mockResolvedValue(undefined);
    (fsPromises.writeFile as jest.Mock).mockResolvedValue(undefined);

    await writeJsonCacheFile("some-cache.json", { foo: "bar" });

    expect(fsPromises.mkdir).toHaveBeenCalledWith(getGlobalStorageRoot(), {
      recursive: true,
    });
    expect(fsPromises.writeFile).toHaveBeenCalledWith(
      path.join(getGlobalStorageRoot(), "some-cache.json"),
      JSON.stringify({ foo: "bar" }, null, 2),
      "utf8",
    );
  });
});
