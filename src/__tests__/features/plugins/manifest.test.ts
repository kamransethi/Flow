import { validateManifest } from "../../../features/plugins/manifest";

describe("validateManifest — happy path", () => {
  it("accepts a valid python-runtime manifest with one command", () => {
    const result = validateManifest({
      manifestVersion: 1,
      id: "markitdown",
      displayName: "Markdown Converter",
      runtime: "python",
      pythonVersion: "3.12",
      entry: "python/runner.py",
      requirements: "requirements.txt",
      commands: [
        {
          id: "convertFile",
          title: "Convert to Markdown",
          whenExtensions: [".pdf"],
          args: ["convert", "${input}", "${output}"],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.manifest.id).toBe("markitdown");
      expect(result.manifest.commands).toHaveLength(1);
    }
  });

  it("accepts a node-runtime manifest with no pythonVersion/requirements", () => {
    const result = validateManifest({
      manifestVersion: 1,
      id: "hello",
      displayName: "Hello Plugin",
      runtime: "node",
      entry: "index.js",
      commands: [
        { id: "sayHello", title: "Say Hello", whenExtensions: [".txt"] },
      ],
    });

    expect(result.ok).toBe(true);
  });

  it("keeps a command's embeddedMediaArgs and rejects a non-string-array one", () => {
    const base = {
      manifestVersion: 1,
      id: "hello",
      displayName: "Hello",
      runtime: "node",
      entry: "index.js",
    };
    const ok = validateManifest({
      ...base,
      commands: [
        { id: "run", title: "Run", embeddedMediaArgs: ["keep-data-uris"] },
      ],
    });
    expect(ok.ok && ok.manifest.commands[0].embeddedMediaArgs).toEqual([
      "keep-data-uris",
    ]);
    const bad = validateManifest({
      ...base,
      commands: [{ id: "run", title: "Run", embeddedMediaArgs: [1] }],
    });
    expect(!bad.ok && bad.error).toMatch(/embeddedMediaArgs/);
  });
});

describe("validateManifest — rejections (FR-006, FR-016)", () => {
  it("rejects an unsupported manifestVersion, naming the mismatch", () => {
    const result = validateManifest({
      manifestVersion: 2,
      id: "foo",
      displayName: "Foo",
      runtime: "node",
      entry: "index.js",
      commands: [{ id: "run", title: "Run" }],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/manifestVersion/);
      expect(result.error).toMatch(/2/);
    }
  });

  it("rejects a python-runtime manifest missing requirements", () => {
    const result = validateManifest({
      manifestVersion: 1,
      id: "foo",
      displayName: "Foo",
      runtime: "python",
      pythonVersion: "3.12",
      entry: "run.py",
      commands: [{ id: "run", title: "Run", args: ["run.py"] }],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/requirements/);
  });

  it("rejects a manifest with zero commands", () => {
    const result = validateManifest({
      manifestVersion: 1,
      id: "foo",
      displayName: "Foo",
      runtime: "node",
      entry: "index.js",
      commands: [],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/commands/);
  });

  it("rejects malformed input without throwing", () => {
    expect(() => validateManifest("not an object")).not.toThrow();
    expect(validateManifest("not an object").ok).toBe(false);
    expect(() => validateManifest(null)).not.toThrow();
    expect(() => validateManifest(undefined)).not.toThrow();
  });

  it("rejects a python command with neither args nor chainsTo", () => {
    const result = validateManifest({
      manifestVersion: 1,
      id: "foo",
      displayName: "Foo",
      runtime: "python",
      pythonVersion: "3.12",
      entry: "run.py",
      requirements: "requirements.txt",
      commands: [{ id: "run", title: "Run" }],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/args and no chainsTo/);
  });

  it("accepts a python command with chainsTo and no args (delegates to the target command)", () => {
    const result = validateManifest({
      manifestVersion: 1,
      id: "foo",
      displayName: "Foo",
      runtime: "python",
      pythonVersion: "3.12",
      entry: "run.py",
      requirements: "requirements.txt",
      commands: [
        { id: "convertFile", title: "Convert", args: ["run.py"] },
        { id: "openAsMarkdown", title: "Open", chainsTo: "convertFile" },
      ],
    });

    expect(result.ok).toBe(true);
  });
});
