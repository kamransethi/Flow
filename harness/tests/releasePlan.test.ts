/** @jest-environment node */
/**
 * ADR 0033: release argument parsing, product-id selection and VSIX paths.
 * The repeatable --product-id set replaces the default identity; primary VSIX
 * filenames match the old release layout while extra identities are prefixed
 * by their publisher to avoid collisions.
 */
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const plan = createRequire(__filename)(
  path.join(REPO, "scripts/lib/releasePlan.js"),
) as {
  parseReleaseArgs(args: string[]): {
    dryRun: boolean;
    gateOnly: boolean;
    skipGithubRelease: boolean;
    productIds: string[];
  };
  packageProductId(pkg: { publisher: string; name: string }): string;
  selectProducts(
    rawIds: string[],
    pkg: { publisher: string; name: string },
  ): Array<{ id: string; publisher: string; name: string }>;
  isPrimaryProduct(
    product: { id: string; publisher: string; name: string },
    pkg: { publisher: string; name: string },
  ): boolean;
  vsixRelativePath(
    version: string,
    product: { id: string; publisher: string; name: string },
    primary: boolean,
  ): string;
  temporaryPackageText(
    packageJsonText: string,
    product: { id: string; publisher: string; name: string },
  ): string;
};

const pkg = { publisher: "kamransethi", name: "gpt-ai-markdown-editor" };

describe("parseReleaseArgs", () => {
  it("defaults to a live release of the package identity", () => {
    expect(plan.parseReleaseArgs([])).toEqual({
      dryRun: false,
      gateOnly: false,
      skipGithubRelease: false,
      productIds: [],
    });
  });

  it("parses dry-run, gate-only, no-github-release and repeatable product ids", () => {
    expect(
      plan.parseReleaseArgs([
        "--dry-run",
        "--product-id",
        "kamransethi.gpt-ai-markdown-editor",
        "--product-id=legacy-publisher.gpt-ai-markdown-editor",
      ]),
    ).toEqual({
      dryRun: true,
      gateOnly: false,
      skipGithubRelease: false,
      productIds: [
        "kamransethi.gpt-ai-markdown-editor",
        "legacy-publisher.gpt-ai-markdown-editor",
      ],
    });
    expect(plan.parseReleaseArgs(["--gate-only"])).toEqual({
      dryRun: false,
      gateOnly: true,
      skipGithubRelease: false,
      productIds: [],
    });
    expect(plan.parseReleaseArgs(["--no-github-release"])).toEqual({
      dryRun: false,
      gateOnly: false,
      skipGithubRelease: true,
      productIds: [],
    });
  });

  it("rejects missing values and unknown flags", () => {
    expect(() => plan.parseReleaseArgs(["--product-id"])).toThrow(
      /needs a value/,
    );
    expect(() => plan.parseReleaseArgs(["--product-id", "--dry-run"])).toThrow(
      /needs a value/,
    );
    expect(() => plan.parseReleaseArgs(["--nope"])).toThrow(/Unknown argument/);
  });
});

describe("selectProducts", () => {
  it("defaults to the package identity", () => {
    expect(plan.packageProductId(pkg)).toBe(
      "kamransethi.gpt-ai-markdown-editor",
    );
    expect(plan.selectProducts([], pkg).map((p) => p.id)).toEqual([
      "kamransethi.gpt-ai-markdown-editor",
    ]);
  });

  it("uses exactly the supplied set, preserving order and dropping duplicates", () => {
    const selected = plan.selectProducts(
      [
        "legacy-publisher.gpt-ai-markdown-editor",
        "kamransethi.gpt-ai-markdown-editor",
        "legacy-publisher.gpt-ai-markdown-editor",
      ],
      pkg,
    );
    expect(selected.map((p) => p.id)).toEqual([
      "legacy-publisher.gpt-ai-markdown-editor",
      "kamransethi.gpt-ai-markdown-editor",
    ]);
    expect(selected[1]).toEqual({
      id: "kamransethi.gpt-ai-markdown-editor",
      publisher: "kamransethi",
      name: "gpt-ai-markdown-editor",
    });
    expect(plan.isPrimaryProduct(selected[1], pkg)).toBe(true);
    expect(plan.isPrimaryProduct(selected[0], pkg)).toBe(false);
  });

  it("requires the package identity as the primary product", () => {
    expect(() =>
      plan.selectProducts(["legacy-publisher.gpt-ai-markdown-editor"], pkg),
    ).toThrow(
      /must include the package identity kamransethi\.gpt-ai-markdown-editor/,
    );
  });
});

describe("vsixRelativePath", () => {
  const [legacy, product] = plan.selectProducts(
    [
      "legacy-publisher.gpt-ai-markdown-editor",
      "kamransethi.gpt-ai-markdown-editor",
    ],
    pkg,
  );

  it("uses the plain name for the primary VSIX and publisher-prefixed name for extras", () => {
    expect(plan.vsixRelativePath("2026.12.2301", product, true)).toBe(
      "releases/v2026.12.2301/gpt-ai-markdown-editor-2026.12.2301.vsix",
    );
    expect(plan.vsixRelativePath("2026.12.2301", legacy, false)).toBe(
      "releases/v2026.12.2301/legacy-publisher.gpt-ai-markdown-editor-2026.12.2301.vsix",
    );
  });
});

describe("temporaryPackageText", () => {
  it("swaps only identity fields and skips prepublish for packaging", () => {
    const original = `${JSON.stringify(
      {
        name: "flow",
        publisher: "kamransethi",
        version: "2026.11.1502",
        scripts: { "vscode:prepublish": "heavy build", test: "jest" },
      },
      null,
      2,
    )}\n`;
    const legacy = {
      id: "legacy-publisher.gpt-ai-markdown-editor",
      publisher: "legacy-publisher",
      name: "gpt-ai-markdown-editor",
    };
    const temp = JSON.parse(plan.temporaryPackageText(original, legacy));
    expect(temp.publisher).toBe("legacy-publisher");
    expect(temp.name).toBe("gpt-ai-markdown-editor");
    expect(temp.version).toBe("2026.11.1502");
    expect(temp.scripts).toEqual({ test: "jest" });
    // The caller restores the original text; the helper does not mutate it.
    expect(JSON.parse(original).publisher).toBe("kamransethi");
  });
});
