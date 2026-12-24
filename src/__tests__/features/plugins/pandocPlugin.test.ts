import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { validateManifest } from "../../../features/plugins/manifest";
import { resolveCommandsForFile } from "../../../features/plugins/commandDispatcher";
import type { ExternalPlugin } from "../../../features/plugins/registry";

const pluginDir = path.resolve(__dirname, "../../../../plugins/pandoc");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require(path.join(pluginDir, "index.js")) as {
  invoke(id: string, ctx: unknown): Promise<void>;
  resolveOutputPath(p: string): string;
  buildPandocArgs(i: string, o: string): string[];
};

const manifestResult = validateManifest(
  JSON.parse(fs.readFileSync(path.join(pluginDir, "plugin.json"), "utf8")),
);

describe("pandoc plugin manifest", () => {
  it("is valid and contributes 'Convert to .md (pandoc)' for .docx", () => {
    expect(manifestResult.ok).toBe(true);
    if (!manifestResult.ok) return;
    const ext: ExternalPlugin = {
      source: "bundled",
      manifestDir: pluginDir,
      projectDir: pluginDir,
      manifest: manifestResult.manifest,
    };
    const titles = resolveCommandsForFile([ext], "/x/report.DOCX").map(
      (m) => m.command.title,
    );
    expect(titles).toEqual(["Convert to .md (pandoc)"]);
  });
});

describe("pandoc plugin", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "pandoc-plugin-"));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.PANDOC_PATH;
  });

  it("avoids overwriting an existing .md", () => {
    const input = path.join(dir, "a.docx");
    fs.writeFileSync(path.join(dir, "a.md"), "x");
    expect(plugin.resolveOutputPath(input)).toBe(path.join(dir, "a-1.md"));
  });

  it("builds gfm args with a format hint and media extraction", () => {
    const args = plugin.buildPandocArgs("/d/a.docx", "/d/a.md");
    expect(args).toEqual(
      expect.arrayContaining([
        "--from",
        "docx",
        "--to",
        "gfm",
        "--extract-media=a-assets",
      ]),
    );
    expect(args[args.length - 1]).toBe("/d/a.docx");
  });

  it("reports a helpful error when pandoc is missing", async () => {
    process.env.PANDOC_PATH = path.join(dir, "no-such-pandoc");
    const ctx = {
      filePath: path.join(dir, "a.html"),
      reportProgress: jest.fn(),
      reportResult: jest.fn(),
    };
    await expect(plugin.invoke("convertToMd", ctx)).rejects.toThrow(
      /pandoc was not found/,
    );
  });

  (process.platform === "win32" ? it.skip : it)(
    "converts a file and reports an openFile action",
    async () => {
      const stub = path.join(dir, "fakepandoc.sh");
      fs.writeFileSync(
        stub,
        '#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; shift; done\necho "# hi" > "$out"\n',
        { mode: 0o755 },
      );
      process.env.PANDOC_PATH = stub;
      const ctx = {
        filePath: path.join(dir, "a.html"),
        reportProgress: jest.fn(),
        reportResult: jest.fn(),
      };
      await plugin.invoke("convertToMd", ctx);
      expect(fs.readFileSync(path.join(dir, "a.md"), "utf8")).toBe("# hi\n");
      expect(ctx.reportResult).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "success",
          actions: [
            { label: "Open", kind: "openFile", target: path.join(dir, "a.md") },
          ],
        }),
      );
    },
  );
});
