#!/usr/bin/env node

/**
 * Build the headless `flow` CLI bundle (ADR 0022): src/cli/main.ts is a thin
 * Node adapter over the shared vscode-free vault engine in src/core/graph.
 * Output goes to dist/cli/ so it can be run directly or published as its own
 * npm package (dist/cli/package.json is generated here).
 *
 * Usage:
 *   node scripts/build-cli.js                  # development build
 *   node scripts/build-cli.js --prod --no-sourcemap
 */

const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const args = process.argv.slice(2);
const isProduction =
  args.includes("--prod") || process.env.NODE_ENV === "production";
const noSourcemap = args.includes("--no-sourcemap");
const root = path.join(__dirname, "..");
const outDir = path.join(root, "dist", "cli");
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);

function buildIdentity() {
  if (process.env.FLOW_CLI_BUILD) return process.env.FLOW_CLI_BUILD;
  try {
    const sha = execSync("git rev-parse --short HEAD", {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return sha || "dev";
  } catch {
    return "dev";
  }
}

async function build() {
  fs.mkdirSync(outDir, { recursive: true });
  if (isProduction || noSourcemap) {
    fs.rmSync(path.join(outDir, "flow.cjs.map"), { force: true });
  }
  await esbuild.build({
    entryPoints: [path.join(root, "src", "cli", "main.ts")],
    bundle: true,
    outfile: path.join(outDir, "flow.cjs"),
    platform: "node",
    format: "cjs",
    target: "node20",
    minify: isProduction,
    sourcemap: !noSourcemap && !isProduction,
    define: {
      __FLOW_CLI_VERSION__: JSON.stringify(pkg.version),
      __FLOW_CLI_BUILD__: JSON.stringify(buildIdentity()),
    },
    // jsonc-parser's default (UMD) build loads parts with a runtime
    // `require("./impl/…")` esbuild cannot bundle; use its ESM build as the
    // extension build does (ADR 0016).
    alias: {
      "jsonc-parser": require.resolve("jsonc-parser/lib/esm/main.js"),
    },
    logLevel: "info",
  });

  // sql.js (GraphDatabase's engine, ADR 0003) loads its wasm next to the bundle.
  const wasmSrc = path.join(
    root,
    "node_modules",
    "sql.js",
    "dist",
    "sql-wasm.wasm",
  );
  if (!fs.existsSync(wasmSrc)) {
    throw new Error("sql.js wasm not found — run npm install");
  }
  fs.copyFileSync(wasmSrc, path.join(outDir, "sql-wasm.wasm"));

  // Publish manifest for `npm publish dist/cli` (name availability must be
  // confirmed before the first release; the source package is the extension).
  fs.writeFileSync(
    path.join(outDir, "package.json"),
    JSON.stringify(
      {
        name: "flow-md-cli",
        version: pkg.version,
        description:
          "Headless CLI for Flow knowledge-graph vaults: broken links, orphans and linking.",
        license: pkg.license || "MIT",
        bin: { flow: "flow.cjs" },
        files: ["flow.cjs", "sql-wasm.wasm"],
        engines: { node: ">=20" },
      },
      null,
      2,
    ) + "\n",
  );
}

build().catch((err) => {
  console.error("CLI build failed:", err);
  process.exit(1);
});
