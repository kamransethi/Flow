/** @jest-environment node */
/**
 * Release preflight helpers: icon dimensions, README media, display-name
 * conflicts and the retrospective feedback row used by scripts/release.mjs.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const checks = createRequire(__filename)(
  path.join(REPO, "scripts/lib/releaseChecks.js"),
) as {
  pngDimensions(buffer: Buffer): { width: number; height: number } | null;
  jpegDimensions(buffer: Buffer): { width: number; height: number } | null;
  validateIcon(root: string, pkg: { icon?: string }): string[];
  relativeReadmeMedia(markdown: string): string[];
  missingReadmeMedia(markdown: string, root: string): string[];
  resolveDisplayName(
    pkg: { displayName?: string },
    nls?: Record<string, string>,
  ): string;
  findDisplayNameConflicts(
    extensions: Array<Record<string, unknown>>,
    productIds: string[],
    displayName: string,
  ): Array<{ id: string; displayName: string }>;
  marketplaceVersionStatus(
    extensions: Array<Record<string, unknown>>,
    productName: string,
    version: string,
  ): string;
  formatFeedbackRow(opts: {
    date: string;
    label: string;
    friction?: string;
    fix?: string;
  }): string;
};

function png(width: number, height: number): Buffer {
  const header = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header);
  header.writeUInt32BE(13, 8);
  header.write("IHDR", 12, "ascii");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}

function jpeg(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(20);
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  buffer[3] = 0xc0;
  buffer.writeUInt16BE(17, 4);
  buffer[5] = 8;
  buffer.writeUInt16BE(height, 7);
  buffer.writeUInt16BE(width, 9);
  buffer[19] = 0xff;
  return buffer;
}

describe("release icon checks", () => {
  it("reads PNG and JPEG dimensions and rejects icons over 1024px", () => {
    expect(checks.pngDimensions(png(1024, 915))).toEqual({
      width: 1024,
      height: 915,
    });
    expect(checks.pngDimensions(Buffer.from("not a png"))).toBeNull();
    expect(checks.jpegDimensions(jpeg(800, 600))).toEqual({
      width: 800,
      height: 600,
    });

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-icon-"));
    try {
      fs.writeFileSync(path.join(dir, "big.png"), png(1092, 976));
      expect(checks.validateIcon(dir, { icon: "big.png" })).toEqual([
        expect.stringContaining("1092x976"),
      ]);
      fs.writeFileSync(path.join(dir, "ok.png"), png(1024, 915));
      expect(checks.validateIcon(dir, { icon: "ok.png" })).toEqual([]);
      fs.writeFileSync(path.join(dir, "big.jpg"), jpeg(2048, 1024));
      expect(checks.validateIcon(dir, { icon: "big.jpg" })).toEqual([
        expect.stringContaining("2048x1024"),
      ]);
      expect(checks.validateIcon(dir, { icon: "missing.png" })).toEqual([
        expect.stringContaining("not found"),
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("README media checks", () => {
  it("collects relative Markdown and HTML image targets and ignores remote URLs", () => {
    const markdown = [
      "![hero](media/readme/hero.png)",
      '<img src="media/readme/office.gif" alt="office">',
      "![badge](https://img.shields.io/badge/x.svg)",
      "![anchor](#section)",
    ].join("\n");
    expect(checks.relativeReadmeMedia(markdown)).toEqual([
      "media/readme/hero.png",
      "media/readme/office.gif",
    ]);
    expect(checks.missingReadmeMedia(markdown, REPO)).toEqual([]);
    expect(checks.missingReadmeMedia("![nope](missing.png)", REPO)).toEqual([
      "missing.png",
    ]);
  });
});

describe("display-name preflight", () => {
  it("resolves localized display names", () => {
    expect(
      checks.resolveDisplayName(
        { displayName: "%displayName%" },
        { displayName: "Flow Markdown Editor" },
      ),
    ).toBe("Flow Markdown Editor");
    expect(checks.resolveDisplayName({ displayName: "Flow" })).toBe("Flow");
  });

  it("finds only exact display-name conflicts from other listings", () => {
    const extensions = [
      {
        publisher: { publisherName: "kamransethi" },
        extensionName: "gpt-ai-markdown-editor",
        displayName: "Flow Markdown Editor",
      },
      {
        publisher: { publisherName: "FlowTeam" },
        extensionName: "Flow",
        displayName: "Flow",
      },
      {
        namespace: "FLOW",
        name: "flow-code",
        displayName: "Flow",
      },
    ];
    expect(
      checks.findDisplayNameConflicts(
        extensions,
        ["kamransethi.gpt-ai-markdown-editor"],
        "Flow",
      ),
    ).toEqual([
      { id: "flowteam.flow", displayName: "Flow" },
      { id: "flow.flow-code", displayName: "Flow" },
    ]);
    expect(
      checks.findDisplayNameConflicts(
        extensions,
        ["kamransethi.gpt-ai-markdown-editor"],
        "Flow Markdown Editor",
      ),
    ).toEqual([]);
  });
});

describe("Marketplace version status", () => {
  it("distinguishes missing, pending validation and validated versions", () => {
    const extensions = [
      {
        extensionName: "gpt-ai-markdown-editor",
        versions: [
          { version: "2026.12.2401", flags: "none" },
          { version: "2026.12.2301", flags: "validated" },
        ],
      },
    ];
    expect(
      checks.marketplaceVersionStatus(
        extensions,
        "gpt-ai-markdown-editor",
        "2026.12.2401",
      ),
    ).toBe("pending validation");
    expect(
      checks.marketplaceVersionStatus(
        extensions,
        "gpt-ai-markdown-editor",
        "2026.12.2301",
      ),
    ).toBe("verified");
    expect(
      checks.marketplaceVersionStatus(
        extensions,
        "gpt-ai-markdown-editor",
        "2026.12.2402",
      ),
    ).toBe("not yet visible");
  });
});

describe("release feedback row", () => {
  it("formats a single escaped table row", () => {
    const row = checks.formatFeedbackRow({
      date: "2026-12-24",
      label: "release v2026.12.2401",
      friction: "A | B\nsecond line",
      fix: "Do X | Y",
    });
    expect(row).toBe(
      "| 2026-12-24 | release v2026.12.2401 | A \\| B second line | Do X \\| Y |",
    );
    expect(
      checks.formatFeedbackRow({ date: "2026-12-24", label: "release v1" }),
    ).toBe("| 2026-12-24 | release v1 | None. | None. |");
  });
});
