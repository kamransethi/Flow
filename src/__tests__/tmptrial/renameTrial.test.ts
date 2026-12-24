import * as fs from "fs";
import * as path from "path";
import { parseMarkdownFile } from "../../core/graph/indexer";
import { findBacklinksToPath } from "../../features/flow/linkGuardian/linkImpactQuery";
import { buildBatchRenamePlan } from "../../features/flow/linkGuardian/renameEditPlan";

const WS = "/tmp/renametrial/ws";

function allMdFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) allMdFiles(p, out);
    else if (e.name.endsWith(".md")) out.push(p);
  }
  return out;
}

it("trial: rename INITIAL_IDEA.md -> OPPORTUNITY_ASSESSMENT.md", async () => {
  if (!fs.existsSync(WS)) {
    console.warn("Skipping trial test: WS does not exist");
    return;
  }
  const files = allMdFiles(WS);
  const links: any[] = [];
  for (const f of files) {
    const rel = path.relative(WS, f).split(path.sep).join("/");
    const parsed = parseMarkdownFile(fs.readFileSync(f, "utf8"), rel);
    for (const l of parsed.links) {
      if (l.linkType !== "markdown") continue;
      links.push({
        sourcePath: rel,
        rawTarget: l.rawTarget,
        lineNumber: l.lineNumber,
        context: l.context,
      });
    }
  }
  console.log("INDEXED MARKDOWN LINKS:", JSON.stringify(links, null, 1));

  const oldRel = "5_Training/Workshop/StakeholderDocs/INITIAL_IDEA.md";
  const backlinks = findBacklinksToPath(links, oldRel, WS);
  console.log(
    "BACKLINKS FOUND:",
    backlinks.length,
    backlinks.map((b) => `${b.sourcePath}:${b.lineNumber} ${b.rawTarget}`),
  );

  const oldFs = path.join(WS, oldRel);
  const newFs = path.join(
    WS,
    "5_Training/Workshop/StakeholderDocs/OPPORTUNITY_ASSESSMENT.md",
  );

  const plan = await buildBatchRenamePlan({
    jobs: [
      {
        oldFsPath: oldFs,
        newFsPath: newFs,
        isDirectory: false,
        backlinks,
        movedFileContent: fs.readFileSync(oldFs, "utf8"),
        nestedFiles: [],
        workspacePath: WS,
      },
    ],
    readFile: (p) => fs.readFileSync(p, "utf8"),
    fileExists: (p) => fs.existsSync(p) || p === newFs,
  });
  console.log(
    "PLAN edits:",
    plan.edits.length,
    plan.edits.map((e) => path.relative(WS, e.fsPath)),
  );
  for (const e of plan.edits) {
    const before = fs
      .readFileSync(e.fsPath === newFs ? oldFs : e.fsPath, "utf8")
      .split("\n");
    const after = e.newContent.split("\n");
    after.forEach((line, i) => {
      if (line !== before[i])
        console.log(
          `  CHANGED ${path.relative(WS, e.fsPath)}:${i + 1}\n    - ${before[i]}\n    + ${line}`,
        );
    });
  }
  const remaining: string[] = [];
  for (const e of plan.edits) {
    e.newContent.split("\n").forEach((line, i) => {
      if (/\]\([^)]*INITIAL_IDEA\.md/.test(line))
        remaining.push(`${path.relative(WS, e.fsPath)}:${i + 1}`);
    });
  }
  console.log("STILL POINTING AT OLD NAME in edited files:", remaining);
});
