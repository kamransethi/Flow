"use strict";
/**
 * Pandoc Converter plugin (runtime: node). Converts the selected document to
 * a sibling GitHub-flavoured Markdown file by running the `pandoc` binary,
 * which must be on PATH (or set via the PANDOC_PATH environment variable).
 * Embedded media is extracted next to the output as `<name>-assets/media/`.
 */

const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const FORMAT_BY_EXT = {
  ".docx": "docx",
  ".odt": "odt",
  ".rtf": "rtf",
  ".epub": "epub",
  ".html": "html",
  ".htm": "html",
  ".tex": "latex",
  ".latex": "latex",
  ".rst": "rst",
  ".org": "org",
  ".textile": "textile",
  ".mediawiki": "mediawiki",
  ".adoc": "asciidoc",
  ".asciidoc": "asciidoc",
  ".typ": "typst",
  ".ipynb": "ipynb",
  ".fb2": "fb2",
  ".opml": "opml",
};

/** Non-colliding sibling `.md` path: `name.md`, then `name-1.md` … */
function resolveOutputPath(inputPath) {
  const dir = path.dirname(inputPath);
  const base = path.basename(inputPath, path.extname(inputPath));
  const candidate = path.join(dir, `${base}.md`);
  if (!fs.existsSync(candidate)) return candidate;
  for (let i = 1; i <= 100; i++) {
    const numbered = path.join(dir, `${base}-${i}.md`);
    if (!fs.existsSync(numbered)) return numbered;
  }
  throw new Error(`Could not find an available filename for ${inputPath}`);
}

/** pandoc argv (no executable) for converting `inputPath` to `outputPath`.
 * Run with cwd = the output directory so image links stay relative. */
function buildPandocArgs(inputPath, outputPath) {
  const ext = path.extname(inputPath).toLowerCase();
  const from = FORMAT_BY_EXT[ext];
  const assets = `${path.basename(outputPath, ".md")}-assets`;
  return [
    ...(from ? ["--from", from] : []),
    "--to",
    "gfm",
    "--wrap=none",
    `--extract-media=${assets}`,
    "--output",
    outputPath,
    inputPath,
  ];
}

function runPandoc(args, cwd) {
  const bin = process.env.PANDOC_PATH || "pandoc";
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { cwd, maxBuffer: 10 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err && err.code === "ENOENT") {
          reject(
            new Error(
              "pandoc was not found. Install it from https://pandoc.org/installing.html and make sure it is on your PATH.",
            ),
          );
        } else if (err) {
          reject(new Error((stderr && stderr.trim()) || err.message));
        } else {
          resolve(stderr);
        }
      },
    );
  });
}

async function invoke(commandId, ctx) {
  if (commandId !== "convertToMd") {
    throw new Error(`unknown command "${commandId}"`);
  }
  if (!ctx.filePath) {
    throw new Error("select a file in the Explorer to convert");
  }
  const outputPath = resolveOutputPath(ctx.filePath);
  ctx.reportProgress(
    `Converting ${path.basename(ctx.filePath)} with pandoc...`,
  );
  const warnings = (
    await runPandoc(
      buildPandocArgs(ctx.filePath, outputPath),
      path.dirname(outputPath),
    )
  ).trim();
  ctx.reportResult({
    status: warnings ? "warning" : "success",
    message: `Created ${path.basename(outputPath)}`,
    detail: warnings || undefined,
    actions: [{ label: "Open", kind: "openFile", target: outputPath }],
  });
}

module.exports = { invoke, resolveOutputPath, buildPandocArgs };
