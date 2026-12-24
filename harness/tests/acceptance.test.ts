/** @jest-environment node */
/**
 * Mockup frame and menu acceptance (harness/docs/ACCEPTANCE.md): frame and
 * required-item extraction, spec + checklist + manifest scaffolding, runnable
 * check validation, evidence hashing including production-surface hashes, and
 * the gate lint.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/acceptance.js"),
) as {
  HEADERS: string[];
  extractMockupManifest(
    html: string,
  ): Array<{ id: string; label: string; item: string; required: string[] }>;
  extractMockupFrames(html: string): string[];
  parseChecklist(text: string): {
    metadata: Record<string, string>;
    rows: Array<Record<string, unknown>>;
    requiredSections: unknown[];
    problems: string[];
  };
  createArtifacts(
    root: string,
    opts: {
      name: string;
      mockup?: string;
      html?: string;
      frames?: string[];
      spec?: string;
      today?: string;
    },
  ): {
    spec: string;
    checklist: string;
    manifest: string;
    rel: string;
    abs: string;
    frames: string[];
  };
  evidenceRelFor(rel: string): string;
  checkCommandProblem(command: string, root: string): string | null;
  screenshotProblem(relPath: string, root: string): string | null;
  surfacePaths(surface: string): string[];
  surfaceProblem(surface: string, root: string): string | null;
  surfaceHashes(root: string, surface: string): Record<string, string>;
  sha256File(abs: string): string;
  validateChecklist(
    root: string,
    rel: string,
    text: string,
    opts?: { requireEvidence?: boolean },
  ): { problems: string[]; complete: number };
  lintAcceptance(
    root: string,
    files?: string[],
  ): { checked: number; complete: number; problems: string[] };
  verifyChecklist(
    root: string,
    file: string,
    opts?: {
      run?: (command: string) => number;
      onCommand?: (command: string) => void;
    },
  ): {
    ok: boolean;
    problems: string[];
    verified: number;
    evidencePath: string | null;
  };
};

function header(): string {
  return [
    `| ${lib.HEADERS.join(" | ")} |`,
    `| ${lib.HEADERS.map(() => "---").join(" | ")} |`,
  ].join("\n");
}

interface RowValues {
  item: string;
  surface: string;
  change: string;
  check: string;
  screenshot: string;
  status: string;
}

function row(values: Partial<RowValues> = {}): string {
  const v = {
    item: "01 Frame",
    surface: "`src/webview/features/foo.ts`",
    change: "Top bar",
    check: "npm run test:visual",
    screenshot: "specs/181-demo/acceptance/demo/01.png",
    status: "complete",
    ...values,
  };
  return `| ${v.item} | ${v.surface} | ${v.change} | ${v.check} | ${v.screenshot} | ${v.status} |`;
}

const DEFAULT_MOCKUP_HTML = [
  '<section class="screen" data-screen="markdown" aria-label="Markdown editor">',
  '<span class="doc-name">note-management.md</span>',
  '<span class="meta-chip">Product · Q4 release</span>',
  "<h1>Note management: requirements</h1>",
  '<span class="rbtn" title="Start presentation">Present</span>',
  "</section>",
].join("\n");

function manifest(
  frames: Array<{
    id: string;
    label: string;
    item: string;
    required: string[];
  }>,
): string {
  return JSON.stringify(
    {
      version: 1,
      name: "Demo",
      mockup: "specs/181-demo/mockup.html",
      mockupSha256: "abc",
      created: "2026-12-19",
      frames,
    },
    null,
    2,
  );
}

function spec(
  item = "01 Frame",
  opts: { status?: string; bullets?: string[] } = {},
): string {
  const bullets = opts.bullets ?? ["Top bar stays in the page"];
  return [
    "# Feature Specification: Demo",
    "",
    "**Mockup**: `specs/181-demo/mockup.html`",
    `**Status**: ${opts.status ?? "In progress"}`,
    "",
    "## Frame requirements",
    "",
    `### ${item}`,
    "",
    ...bullets.map((b) => `- ${b}`),
    "",
  ].join("\n");
}

interface FixtureOptions {
  rows?: string[];
  status?: string;
  bullets?: string[];
  checked?: boolean;
  frames?: Array<{
    id: string;
    label: string;
    item: string;
    required: string[];
  }>;
  manifestFrames?: Array<{
    id: string;
    label: string;
    item: string;
    required: string[];
  }>;
}

let root: string;
const write = (rel: string, text: string): void => {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
};

function writeFixture(opts: FixtureOptions = {}): void {
  write("specs/181-demo/mockup.html", DEFAULT_MOCKUP_HTML);
  const item = "01 Frame";
  const required = opts.bullets ?? ["Top bar stays in the page"];
  const frames = opts.frames ?? [{ id: "01", label: "", item, required }];
  write(
    "specs/181-demo/spec.md",
    spec(item, { status: opts.status, bullets: opts.bullets }),
  );
  write(
    "specs/181-demo/acceptance/demo.frames.json",
    manifest(opts.manifestFrames ?? frames),
  );
  const rows = opts.rows ?? [row()];
  const requiredSections: string[] = [];
  for (const r of rows) {
    const frame = frames.find((f) => r.includes(f.item)) ?? frames[0];
    const mark = opts.checked === false ? " " : "x";
    requiredSections.push(
      `### ${frame.item}`,
      "",
      ...frame.required.map((b) => `- [${mark}] ${b}`),
      "",
    );
  }
  write(
    "specs/181-demo/acceptance/demo.md",
    [
      "# Frame acceptance — demo",
      "",
      "Spec: specs/181-demo/spec.md",
      "Mockup: specs/181-demo/mockup.html",
      "Manifest: specs/181-demo/acceptance/demo.frames.json",
      "Created: 2026-12-19",
      "",
      header(),
      ...rows,
      "",
      "## Required items",
      "",
      ...requiredSections,
    ].join("\n"),
  );
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "acceptance-")));
  write(
    "package.json",
    JSON.stringify({
      scripts: {
        test: "jest",
        "test:visual": "playwright test --grep @visual",
      },
    }),
  );
  write("src/webview/features/foo.ts", "export const surface = 1;\n");
  write("specs/181-demo/acceptance/demo/01.png", "fake png bytes");
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("mockup frames and scaffolding", () => {
  it("extracts data-screen sections with required elements in order", () => {
    expect(lib.extractMockupManifest(DEFAULT_MOCKUP_HTML)).toEqual([
      {
        id: "markdown",
        label: "Markdown editor",
        item: "markdown — Markdown editor",
        required: [
          "note-management.md",
          "Product · Q4 release",
          "Note management: requirements",
          "Present",
          "Start presentation",
        ],
      },
    ]);
    expect(lib.extractMockupFrames(DEFAULT_MOCKUP_HTML)).toEqual([
      "markdown — Markdown editor",
    ]);
  });

  it("creates a spec, frame manifest and checklist with required items", () => {
    fs.rmSync(path.join(root, "specs"), { recursive: true, force: true });
    write("mockup.html", DEFAULT_MOCKUP_HTML);
    const result = lib.createArtifacts(root, {
      name: "Demo",
      mockup: "mockup.html",
      today: "2026-12-19",
    });
    expect(result.spec).toBe("specs/001-demo/spec.md");
    expect(result.checklist).toBe("specs/001-demo/acceptance/demo.md");
    expect(result.manifest).toBe("specs/001-demo/acceptance/demo.frames.json");
    const specText = fs.readFileSync(path.join(root, result.spec), "utf8");
    expect(specText).toContain("**Status**: Draft");
    expect(specText).toContain("### markdown — Markdown editor");
    expect(specText).toContain("- Product · Q4 release");
    const mockupCopy = "specs/001-demo/mockup.html";
    expect(specText).toContain(`**Mockup**: \`${mockupCopy}\``);
    expect(fs.readFileSync(path.join(root, mockupCopy), "utf8")).toBe(
      DEFAULT_MOCKUP_HTML,
    );
    const checklist = fs.readFileSync(
      path.join(root, result.checklist),
      "utf8",
    );
    expect(checklist).toContain(`Mockup: ${mockupCopy}`);
    expect(checklist).toContain(
      "| markdown — Markdown editor | | | | | todo |",
    );
    expect(checklist).toContain("- [ ] Product · Q4 release");
    expect(() =>
      lib.createArtifacts(root, { name: "Demo", mockup: "mockup.html" }),
    ).toThrow(/already exists/);
  });

  it("refuses an empty mockup without explicit frames", () => {
    write("mockup.html", "<div>no frames</div>");
    expect(() =>
      lib.createArtifacts(root, { name: "Empty", mockup: "mockup.html" }),
    ).toThrow(/no <section data-screen/);
    const result = lib.createArtifacts(root, {
      name: "Manual",
      frames: ["Frame one", "Menu: Table"],
    });
    expect(result.frames).toEqual(["Frame one", "Menu: Table"]);
    expect(
      fs.readFileSync(path.join(root, result.checklist), "utf8"),
    ).toContain("| Menu: Table | | | | | todo |");
  });
});

describe("checklist validation and evidence", () => {
  it("passes a valid todo checklist with unchecked required items", () => {
    writeFixture({ rows: [row({ status: "todo" })], checked: false });
    expect(lib.lintAcceptance(root)).toMatchObject({
      checked: 1,
      complete: 0,
      problems: [],
    });
  });

  it("rejects a complete row without evidence, then passes after verify", () => {
    writeFixture();
    expect(lib.lintAcceptance(root).problems.join("\n")).toContain(
      "missing evidence",
    );

    const seen: string[] = [];
    const result = lib.verifyChecklist(
      root,
      "specs/181-demo/acceptance/demo.md",
      {
        run: (cmd) => {
          seen.push(cmd);
          return 0;
        },
      },
    );
    expect(result).toMatchObject({
      ok: true,
      verified: 1,
      evidencePath: "specs/181-demo/acceptance/demo.evidence.json",
    });
    expect(seen).toEqual(["npm run test:visual"]);
    expect(lib.lintAcceptance(root).problems).toEqual([]);

    const evidence = JSON.parse(
      fs.readFileSync(path.join(root, result.evidencePath as string), "utf8"),
    ) as {
      version: number;
      verifiedAt: string;
      items: Record<
        string,
        { sha256: string; surfaceHashes: Record<string, string> }
      >;
    };
    expect(evidence.version).toBe(2);
    expect(evidence.verifiedAt).toBeTruthy();
    expect(evidence.items["01 Frame"].sha256).toBe(
      lib.sha256File(path.join(root, "specs/181-demo/acceptance/demo/01.png")),
    );
    expect(evidence.items["01 Frame"].surfaceHashes).toEqual({
      "src/webview/features/foo.ts": lib.sha256File(
        path.join(root, "src/webview/features/foo.ts"),
      ),
    });
  });

  it("hashes production surfaces the same for LF and CRLF checkouts", () => {
    write("src/webview/features/foo.ts", "export const surface = 1;\n");
    const lf = lib.surfaceHashes(root, "`src/webview/features/foo.ts`");
    fs.writeFileSync(
      path.join(root, "src/webview/features/foo.ts"),
      "export const surface = 1;\r\n",
      "utf8",
    );
    expect(lib.surfaceHashes(root, "`src/webview/features/foo.ts`")).toEqual(
      lf,
    );
  });

  it("fails verify when a check fails and does not write evidence", () => {
    writeFixture();
    const result = lib.verifyChecklist(
      root,
      "specs/181-demo/acceptance/demo.md",
      {
        run: () => 2,
      },
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join("\n")).toContain("exited with 2");
    expect(
      fs.existsSync(
        path.join(root, "specs/181-demo/acceptance/demo.evidence.json"),
      ),
    ).toBe(false);
  });

  it("runs each distinct check once for several complete rows", () => {
    const frames = [
      { id: "01", label: "", item: "01 Frame", required: ["Top bar"] },
      { id: "02", label: "", item: "02 Menu", required: ["Menu opens"] },
    ];
    const rows = [
      row({ item: "01 Frame" }),
      row({
        item: "02 Menu",
        screenshot: "specs/181-demo/acceptance/demo/01.png",
      }),
    ];
    writeFixture({ frames, rows });
    // rebuild spec/manifest for the second frame
    write("specs/181-demo/acceptance/demo.frames.json", manifest(frames));
    write(
      "specs/181-demo/spec.md",
      `${spec("01 Frame", { bullets: ["Top bar"] }).replace("## Frame requirements\n", "## Frame requirements\n\n### 02 Menu\n\n- Menu opens\n")}`,
    );
    let calls = 0;
    const result = lib.verifyChecklist(
      root,
      "specs/181-demo/acceptance/demo.md",
      {
        run: () => {
          calls++;
          return 0;
        },
      },
    );
    expect(result).toMatchObject({ ok: true, verified: 2 });
    expect(calls).toBe(1);
  });

  it("rejects stale screenshot hashes and missing files", () => {
    writeFixture();
    lib.verifyChecklist(root, "specs/181-demo/acceptance/demo.md", {
      run: () => 0,
    });
    write("specs/181-demo/acceptance/demo/01.png", "changed bytes");
    expect(lib.lintAcceptance(root).problems.join("\n")).toContain(
      "screenshot changed since verification",
    );
    fs.rmSync(path.join(root, "specs/181-demo/acceptance/demo/01.png"));
    expect(lib.lintAcceptance(root).problems.join("\n")).toContain(
      "file does not exist",
    );
  });

  it("rejects production surface changes after verification", () => {
    writeFixture();
    lib.verifyChecklist(root, "specs/181-demo/acceptance/demo.md", {
      run: () => 0,
    });
    write("src/webview/features/foo.ts", "export const surface = 2;\n");
    expect(lib.lintAcceptance(root).problems.join("\n")).toContain(
      "production surface src/webview/features/foo.ts changed since verification",
    );
  });

  it("rejects unchecked required items and a Draft spec on complete rows", () => {
    writeFixture({ checked: false, status: "Draft" });
    const problems = lib.lintAcceptance(root).problems.join("\n");
    expect(problems).toContain("required item(s) still unchecked");
    expect(problems).toContain("still Draft");
  });

  it("rejects a checklist that drifts from the mockup manifest or spec", () => {
    writeFixture({
      manifestFrames: [
        { id: "01", label: "", item: "01 Frame", required: ["Top bar"] },
        { id: "02", label: "", item: "02 Menu", required: ["Menu opens"] },
      ],
    });
    writeFixture({
      rows: [row({ status: "todo" })],
    });
    write(
      "specs/181-demo/acceptance/demo.frames.json",
      manifest([
        { id: "01", label: "", item: "01 Frame", required: ["Top bar"] },
        { id: "02", label: "", item: "02 Menu", required: ["Menu opens"] },
      ]),
    );
    const problems = lib.lintAcceptance(root).problems.join("\n");
    expect(problems).toContain("missing checklist row(s)");
  });

  it("rejects mockup metadata outside specs/ or missing, and manifest drift", () => {
    writeFixture({ rows: [row({ status: "todo" })], checked: false });
    write(
      "specs/181-demo/spec.md",
      spec().replace(
        "**Mockup**: `specs/181-demo/mockup.html`",
        "**Mockup**: `specs/../README.md`",
      ),
    );
    write(
      "specs/181-demo/acceptance/demo.md",
      fs
        .readFileSync(
          path.join(root, "specs/181-demo/acceptance/demo.md"),
          "utf8",
        )
        .replace(
          "Mockup: specs/181-demo/mockup.html",
          "Mockup: specs/../README.md",
        ),
    );
    let problems = lib.lintAcceptance(root).problems.join("\n");
    expect(problems).toContain("Mockup metadata must point under specs/");

    writeFixture({ rows: [row({ status: "todo" })], checked: false });
    write(
      "specs/181-demo/acceptance/demo.frames.json",
      manifest([
        { id: "01", label: "", item: "01 Frame", required: ["Top bar"] },
      ]).replace("specs/181-demo/mockup.html", "specs/181-demo/other.html"),
    );
    problems = lib.lintAcceptance(root).problems.join("\n");
    expect(problems).toContain("manifest mockup");
  });

  it("survives malformed manifest frames without throwing", () => {
    writeFixture({ rows: [row({ status: "todo" })], checked: false });
    write(
      "specs/181-demo/acceptance/demo.frames.json",
      JSON.stringify({
        version: 1,
        name: "Demo",
        mockup: "specs/181-demo/mockup.html",
        mockupSha256: "abc",
        created: "2026-12-19",
        frames: [null],
      }),
    );
    expect(() => lib.lintAcceptance(root)).not.toThrow();
    expect(lib.lintAcceptance(root).problems.join("\n")).toContain(
      "not in the mockup manifest",
    );
  });

  it("rejects unknown scripts, shell metacharacters, traversal, surfaces and screenshot paths", () => {
    expect(lib.checkCommandProblem("npm run nope", root)).toContain(
      'npm script "nope"',
    );
    expect(
      lib.checkCommandProblem("npx jest src/__tests__/missing.test.ts", root),
    ).toContain("test path not found");
    expect(lib.checkCommandProblem("npm run test:visual", root)).toBeNull();
    expect(lib.checkCommandProblem("npx jest", root)).toBeNull();
    expect(
      lib.checkCommandProblem("npm run test:visual || true", root),
    ).toContain("shell metacharacters");
    expect(lib.surfacePaths("`src/webview/features/foo.ts`")).toEqual([
      "src/webview/features/foo.ts",
    ]);
    expect(lib.surfaceProblem("`src/webview/nope.ts`", root)).toContain(
      "path not found",
    );
    expect(
      lib.surfaceProblem("`src/../specs/181-demo/mockup.html`", root),
    ).toContain("must stay inside the repo");
    expect(lib.surfaceProblem("Presentation mode", root)).toContain(
      "must name at least one existing repo path",
    );
    expect(
      Object.keys(lib.surfaceHashes(root, "`src/webview/features/foo.ts`")),
    ).toEqual(["src/webview/features/foo.ts"]);

    write("tmp/shot.png", "x");
    expect(lib.screenshotProblem("tmp/shot.png", root)).toContain(
      "committed path",
    );
    expect(lib.screenshotProblem("./tmp/shot.png", root)).toContain(
      "committed path",
    );
    expect(lib.screenshotProblem("TMP/shot.png", root)).toContain(
      "committed path",
    );
    expect(
      lib.screenshotProblem("specs/181-demo/acceptance/demo/01.png", root),
    ).toBeNull();
  });

  it("rejects invalid statuses and duplicate frame names", () => {
    writeFixture({
      rows: [
        row({ status: "done" }),
        row({ item: "01 Frame", status: "todo" }),
      ],
    });
    const problems = lib.lintAcceptance(root).problems.join("\n");
    expect(problems).toContain('status "done" must be one of');
    expect(problems).toContain('duplicate frame / menu "01 Frame"');
  });
});

describe("acceptance CLI", () => {
  it("creates spec, manifest and checklist from a mockup with the env root", () => {
    fs.rmSync(path.join(root, "specs"), { recursive: true, force: true });
    write("mockup.html", DEFAULT_MOCKUP_HTML);
    const cli = path.join(REPO, "harness/bin/acceptance.js");
    const run = spawnSync(
      process.execPath,
      [cli, "new", "Demo", "--html", "mockup.html"],
      {
        cwd: root,
        env: { ...process.env, ACCEPTANCE_ROOT: root },
        encoding: "utf8",
      },
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("specs/001-demo/acceptance/demo.md");
    expect(
      fs.readFileSync(
        path.join(root, "specs/001-demo/acceptance/demo.md"),
        "utf8",
      ),
    ).toContain("| markdown — Markdown editor | | | | | todo |");
    expect(fs.existsSync(path.join(root, "specs/001-demo/spec.md"))).toBe(true);
    expect(
      fs.existsSync(
        path.join(root, "specs/001-demo/acceptance/demo.frames.json"),
      ),
    ).toBe(true);
  });
});
