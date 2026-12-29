/** Locate the CLI's dist assets (side bundles + icon index) at runtime. */
import * as fs from "fs";
import * as path from "path";

export interface CliAssets {
  distDir: string;
  bundleDir: string;
  iconIndex: string;
}

function looksLikeDist(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, "side-bundles")) ||
    fs.existsSync(path.join(dir, "icons", "index.json"))
  );
}

export function resolveCliAssets(
  env: NodeJS.ProcessEnv = process.env,
): CliAssets {
  const explicit = env.FLOW_DIST_DIR?.trim();
  if (explicit) {
    return assetsAt(path.resolve(explicit));
  }
  const candidates = [
    __dirname,
    path.resolve(__dirname, ".."),
    path.resolve(__dirname, "..", "..", "dist"),
    path.resolve(process.cwd(), "dist"),
  ];
  const distDir =
    candidates.find(looksLikeDist) ??
    path.resolve(__dirname, "..", "..", "dist");
  return assetsAt(distDir);
}

export function assetsAt(distDir: string): CliAssets {
  const bundleDir = path.join(distDir, "side-bundles");
  return {
    distDir,
    bundleDir,
    iconIndex: path.join(distDir, "icons", "index.json"),
  };
}
