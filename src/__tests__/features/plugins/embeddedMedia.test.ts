import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  extractEmbeddedMedia,
  extractEmbeddedMediaToFolder,
  resolveConversionMediaFolder,
} from "../../../features/plugins/embeddedMedia";

const PNG_B64 = Buffer.from("png-bytes").toString("base64");
const EMF_B64 = Buffer.from("emf-bytes").toString("base64");

describe("extractEmbeddedMedia", () => {
  it("replaces each base64 image with a link and returns its bytes", () => {
    const md = `# T\n\n![](data:image/png;base64,${PNG_B64})\n\n![Chart](data:image/x-emf;base64,${EMF_B64})\n`;
    const out = extractEmbeddedMedia(md, {
      fileStem: "doc",
      linkPrefix: "./doc",
      isTaken: () => false,
    });
    expect(out.markdown).toBe(
      "# T\n\n![](./doc/doc-1.png)\n\n![Chart](./doc/doc-2.emf)\n",
    );
    expect(out.files).toEqual([
      { fileName: "doc-1.png", data: Buffer.from("png-bytes") },
      { fileName: "doc-2.emf", data: Buffer.from("emf-bytes") },
    ]);
  });

  it("writes identical images once and links every occurrence to that file", () => {
    const md = `![](data:image/png;base64,${PNG_B64}) and ![](data:image/png;base64,${PNG_B64})`;
    const out = extractEmbeddedMedia(md, {
      fileStem: "d",
      linkPrefix: "./m",
      isTaken: () => false,
    });
    expect(out.files).toHaveLength(1);
    expect(out.markdown).toBe("![](./m/d-1.png) and ![](./m/d-1.png)");
  });

  it("rewrites HTML <img> data URIs too", () => {
    const md = `<img src="data:image/jpeg;base64,${PNG_B64}" alt="x">`;
    const out = extractEmbeddedMedia(md, {
      fileStem: "d",
      linkPrefix: "./m",
      isTaken: () => false,
    });
    expect(out.markdown).toBe('<img src="./m/d-1.jpg" alt="x">');
  });

  it("skips names already taken in the media folder", () => {
    const taken = new Set(["d-1.png"]);
    const out = extractEmbeddedMedia(`![](data:image/png;base64,${PNG_B64})`, {
      fileStem: "d",
      linkPrefix: "./m",
      isTaken: (n) => taken.has(n),
    });
    expect(out.files[0].fileName).toBe("d-2.png");
  });

  it("percent-encodes spaces in the link but not in the file name", () => {
    const out = extractEmbeddedMedia(`![](data:image/png;base64,${PNG_B64})`, {
      fileStem: "my doc",
      linkPrefix: "./my doc",
      isTaken: () => false,
    });
    expect(out.files[0].fileName).toBe("my doc-1.png");
    expect(out.markdown).toBe("![](./my%20doc/my%20doc-1.png)");
  });

  it("leaves markitdown's truncated placeholders and ordinary links alone", () => {
    const md = "![](data:image/png;base64...) ![](./a.png)";
    const out = extractEmbeddedMedia(md, {
      fileStem: "d",
      linkPrefix: "./m",
      isTaken: () => false,
    });
    expect(out.markdown).toBe(md);
    expect(out.files).toHaveLength(0);
  });
});

describe("resolveConversionMediaFolder", () => {
  const out = path.join("/w", "docs", "report.md");

  it("sameNameFolder → a folder named after the Markdown file", () => {
    expect(
      resolveConversionMediaFolder(out, "/w", "sameNameFolder", "media"),
    ).toBe(path.join("/w", "docs", "report"));
  });

  it("relativeToDocument → the media subfolder next to the file", () => {
    expect(
      resolveConversionMediaFolder(out, "/w", "relativeToDocument", "media"),
    ).toBe(path.join("/w", "docs", "media"));
  });

  it("workspaceFolder → the media subfolder at the workspace root", () => {
    expect(
      resolveConversionMediaFolder(out, "/w", "workspaceFolder", "assets"),
    ).toBe(path.join("/w", "assets"));
  });

  it("workspaceFolder outside a workspace falls back to next to the file", () => {
    expect(
      resolveConversionMediaFolder(out, null, "workspaceFolder", "media"),
    ).toBe(path.join("/w", "docs", "media"));
  });
});

describe("extractEmbeddedMediaToFolder", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-media-"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("writes the images, rewrites the Markdown and reports the count", async () => {
    const mdPath = path.join(dir, "report.md");
    fs.writeFileSync(mdPath, `![](data:image/png;base64,${PNG_B64})\n`);
    fs.mkdirSync(path.join(dir, "report"));
    fs.writeFileSync(path.join(dir, "report", "report-1.png"), "older");

    const count = await extractEmbeddedMediaToFolder(
      mdPath,
      path.join(dir, "report"),
    );

    expect(count).toBe(1);
    expect(fs.readFileSync(mdPath, "utf8")).toBe(
      "![](./report/report-2.png)\n",
    );
    expect(
      fs.readFileSync(path.join(dir, "report", "report-2.png"), "utf8"),
    ).toBe("png-bytes");
    expect(
      fs.readFileSync(path.join(dir, "report", "report-1.png"), "utf8"),
    ).toBe("older");
  });

  it("creates nothing when the Markdown has no embedded images", async () => {
    const mdPath = path.join(dir, "plain.md");
    fs.writeFileSync(mdPath, "# Plain\n");
    const count = await extractEmbeddedMediaToFolder(
      mdPath,
      path.join(dir, "plain"),
    );
    expect(count).toBe(0);
    expect(fs.existsSync(path.join(dir, "plain"))).toBe(false);
  });
});
