"use strict";
/**
 * scripts/lib/releaseCredentials.js — resolve release registry tokens for a
 * product ID (`<publisher>.<name>`). Reads CREDENTIALS.env only when the
 * environment does not already provide the key and never includes a token
 * value in an error.
 */

const fs = require("fs");

const PRODUCT_ID = /^([a-z0-9][a-z0-9-]*)\.([a-z0-9][a-z0-9_-]*)$/;

function parseProductId(value) {
  const match = PRODUCT_ID.exec(String(value ?? "").trim());
  if (!match) {
    throw new Error(
      `Invalid product id "${value}"; expected <publisher>.<name> using lowercase letters, digits, "-" or "_".`,
    );
  }
  return { id: `${match[1]}.${match[2]}`, publisher: match[1], name: match[2] };
}

function publisherEnvSuffix(publisher) {
  return String(publisher).toUpperCase().replace(/[^A-Z0-9]+/g, "_");
}

function tokenKeyCandidates(product, registry) {
  const prefix =
    registry === "marketplace"
      ? "VSCODE_MARKETPLACE_PAT"
      : registry === "openvsx"
        ? "OPEN_VSX_PAT"
        : null;
  if (!prefix) throw new Error(`Unknown release registry: ${registry}`);
  return [`${prefix}_${publisherEnvSuffix(product.publisher)}`, prefix];
}

function parseCredentialText(text) {
  const values = new Map();
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^export\s+/.test(line)) line = line.replace(/^export\s+/, "");
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values.set(key, value);
  }
  return values;
}

function readCredentialFile(filePath) {
  try {
    return parseCredentialText(fs.readFileSync(filePath, "utf8"));
  } catch {
    return new Map();
  }
}

function resolveToken({ product, registry, env = process.env, filePath }) {
  const candidates = tokenKeyCandidates(product, registry);
  for (const key of candidates) {
    const value = typeof env[key] === "string" ? env[key].trim() : "";
    if (value) return { key, value };
  }
  if (filePath) {
    const values = readCredentialFile(filePath);
    for (const key of candidates) {
      const value = (values.get(key) || "").trim();
      if (value) return { key, value };
    }
  }
  const fallback = candidates.length > 1 ? ` (or ${candidates[1]})` : "";
  throw new Error(
    `Missing ${registry} token for ${product.id}: set ${candidates[0]}${fallback} in ${filePath || "the environment"} or the environment.`,
  );
}

module.exports = {
  parseProductId,
  publisherEnvSuffix,
  tokenKeyCandidates,
  parseCredentialText,
  resolveToken,
};
