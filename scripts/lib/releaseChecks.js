"use strict";
/**
 * scripts/lib/releaseChecks.js — cheap release preflight checks and the
 * retrospective row helper used by scripts/release.mjs.
 */

const fs = require("fs");
const path = require("path");

const MAX_ICON_DIMENSION = 1024;

function pngDimensions(buffer) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (
    !buffer ||
    buffer.length < 24 ||
    signature.some((byte, index) => buffer[index] !== byte) ||
    buffer.toString("ascii", 12, 16) !== "IHDR"
  ) {
    return null;
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function jpegDimensions(buffer) {
  if (
    !buffer ||
    buffer.length < 4 ||
    buffer[0] !== 0xff ||
    buffer[1] !== 0xd8
  ) {
    return null;
  }
  let offset = 2;
  while (offset + 9 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buffer[offset + 1];
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) return null;
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2) return null;
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }
  return null;
}

function imageDimensions(buffer) {
  return pngDimensions(buffer) ?? jpegDimensions(buffer);
}

/** Errors that would make the Marketplace reject the package icon. */
function validateIcon(root, packageJson) {
  if (!packageJson.icon) return [];
  const iconPath = path.join(root, packageJson.icon);
  if (!fs.existsSync(iconPath)) {
    return [`Package icon not found: ${packageJson.icon}`];
  }
  const dimensions = imageDimensions(fs.readFileSync(iconPath));
  if (!dimensions) {
    return [
      `Package icon ${packageJson.icon} is not a readable PNG or JPEG; use a PNG/JPEG icon.`,
    ];
  }
  if (
    dimensions.width > MAX_ICON_DIMENSION ||
    dimensions.height > MAX_ICON_DIMENSION
  ) {
    return [
      `Package icon ${packageJson.icon} is ${dimensions.width}x${dimensions.height}; the VS Code Marketplace allows at most ${MAX_ICON_DIMENSION}x${MAX_ICON_DIMENSION}. Resize it before releasing.`,
    ];
  }
  return [];
}

/** Local image targets referenced by Markdown/HTML in a README. */
function relativeReadmeMedia(markdown) {
  const refs = [];
  const add = (raw) => {
    const target = raw.trim().replace(/^<|>$/g, "");
    if (
      !target ||
      /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target) ||
      target.startsWith("/")
    ) {
      return;
    }
    const withoutQuery = target.split(/[?#]/)[0];
    if (!withoutQuery) return;
    let decoded = withoutQuery;
    try {
      decoded = decodeURIComponent(withoutQuery);
    } catch {
      // Keep the raw target when it is not valid percent-encoding.
    }
    if (!refs.includes(decoded)) refs.push(decoded);
  };
  for (const match of markdown.matchAll(
    /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g,
  )) {
    add(match[1]);
  }
  for (const match of markdown.matchAll(
    /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi,
  )) {
    add(match[1]);
  }
  return refs;
}

function missingReadmeMedia(markdown, root) {
  return relativeReadmeMedia(markdown).filter(
    (rel) => !fs.existsSync(path.join(root, rel)),
  );
}

function resolveDisplayName(packageJson, nls = {}) {
  const raw =
    typeof packageJson.displayName === "string"
      ? packageJson.displayName.trim()
      : "";
  const key = /^%([^%]+)%$/.exec(raw);
  const resolved = key ? nls[key[1]] : raw;
  return typeof resolved === "string" ? resolved.trim() : "";
}

function extensionId(extension) {
  const publisher =
    extension.publisher?.publisherName ??
    extension.publisher?.publisher ??
    extension.publisher ??
    extension.namespace;
  const name = extension.extensionName ?? extension.name;
  return publisher && name ? `${publisher}.${name}`.toLowerCase() : "";
}

/** Extensions from another listing that already use `displayName` exactly. */
function findDisplayNameConflicts(extensions, productIds, displayName) {
  const wanted = String(displayName || "")
    .trim()
    .toLowerCase();
  if (!wanted) return [];
  const selected = new Set(productIds.map((id) => String(id).toLowerCase()));
  const conflicts = new Map();
  for (const extension of extensions || []) {
    const id = extensionId(extension);
    if (!id || selected.has(id)) continue;
    if (
      String(extension.displayName || "")
        .trim()
        .toLowerCase() !== wanted
    ) {
      continue;
    }
    conflicts.set(id, {
      id,
      displayName: String(extension.displayName || "").trim(),
    });
  }
  return [...conflicts.values()];
}

/**
 * Marketplace visibility for one extension version: `verified` only when the
 * version is present and validated; a freshly uploaded version can sit in
 * `pending validation` while the public listing still serves the old one.
 */
function marketplaceVersionStatus(extensions, productName, version) {
  const wanted = String(productName || "").toLowerCase();
  const extension = (extensions || []).find(
    (entry) => String(entry.extensionName || "").toLowerCase() === wanted,
  );
  const match = (extension?.versions || []).find(
    (entry) => String(entry.version) === String(version),
  );
  if (!match) return "not yet visible";
  return String(match.flags || "")
    .toLowerCase()
    .includes("validated")
    ? "verified"
    : "pending validation";
}

function escapeCell(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

function formatFeedbackRow({ date, label, friction, fix }) {
  return `| ${escapeCell(date)} | ${escapeCell(label)} | ${escapeCell(friction || "None.")} | ${escapeCell(fix || "None.")} |`;
}

module.exports = {
  MAX_ICON_DIMENSION,
  pngDimensions,
  jpegDimensions,
  imageDimensions,
  validateIcon,
  relativeReadmeMedia,
  missingReadmeMedia,
  resolveDisplayName,
  findDisplayNameConflicts,
  marketplaceVersionStatus,
  formatFeedbackRow,
};
