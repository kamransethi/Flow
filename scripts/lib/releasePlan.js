"use strict";
/**
 * scripts/lib/releasePlan.js — pure release argument, product-id and VSIX path
 * helpers for scripts/release.mjs.
 */

const { parseProductId } = require("./releaseCredentials.js");

function parseReleaseArgs(args) {
  const opts = {
    dryRun: false,
    gateOnly: false,
    skipGithubRelease: false,
    productIds: [],
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--gate-only") opts.gateOnly = true;
    else if (arg === "--no-github-release") opts.skipGithubRelease = true;
    else if (arg === "--product-id") {
      const value = args[++i];
      if (!value || value.startsWith("--")) {
        throw new Error("--product-id needs a value: <publisher>.<name>.");
      }
      opts.productIds.push(value);
    } else if (arg.startsWith("--product-id=")) {
      opts.productIds.push(arg.slice("--product-id=".length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function packageProductId(pkg) {
  return `${pkg.publisher}.${pkg.name}`;
}

function selectProducts(rawIds, pkg) {
  const ids = rawIds && rawIds.length ? rawIds : [packageProductId(pkg)];
  const seen = new Set();
  const products = [];
  for (const raw of ids) {
    const product = parseProductId(raw);
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    products.push(product);
  }
  const primaryId = packageProductId(pkg);
  if (!products.some((product) => product.id === primaryId)) {
    throw new Error(
      `The product set must include the package identity ${primaryId} as the primary product; add --product-id ${primaryId}.`,
    );
  }
  return products;
}

function isPrimaryProduct(product, pkg) {
  return product.publisher === pkg.publisher && product.name === pkg.name;
}

function vsixRelativePath(version, product, primary) {
  const filename = primary
    ? `${product.name}-${version}.vsix`
    : `${product.publisher}.${product.name}-${version}.vsix`;
  return `releases/v${version}/${filename}`;
}

/** package.json text for packaging a product ID without re-running prepublish. */
function temporaryPackageText(packageJsonText, product) {
  const pkg = JSON.parse(packageJsonText);
  pkg.publisher = product.publisher;
  pkg.name = product.name;
  if (pkg.scripts) delete pkg.scripts["vscode:prepublish"];
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

module.exports = {
  parseReleaseArgs,
  packageProductId,
  selectProducts,
  isPrimaryProduct,
  vsixRelativePath,
  temporaryPackageText,
};
