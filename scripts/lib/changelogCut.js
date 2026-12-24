"use strict";
/**
 * scripts/lib/changelogCut.js — CHANGELOG.md cut-over for scripts/release.mjs.
 *
 * The "## [Unreleased]" heading may carry an inline compare link
 * ("## [Unreleased](<repo>/compare/v<last>...HEAD)"). Its body runs to the
 * first "\n\n---\n". A release moves that body under a linked, dated version
 * heading and leaves "_Nothing yet._" under a fresh linked Unreleased heading.
 * Release notes may be generated from the version headings.
 */

const UNRELEASED_RE =
  /^## \[Unreleased\](?:\([^)\n]*\))?[ \t]*\n\n([\s\S]*?)\n\n---\n/m;

/** The trimmed Unreleased body, or null when the section is missing. */
function readUnreleased(changelog) {
  const match = UNRELEASED_RE.exec(changelog);
  return match ? match[1].trim() : null;
}

/** The version heading line cutRelease writes for `version`. */
function versionHeading({ version, previousVersion, date, repoUrl }) {
  return `## [${version}](${repoUrl}/compare/v${previousVersion}...v${version}) — ${date}`;
}

/** Moves the Unreleased body into a new version section. Throws when there is none. */
function cutRelease(changelog, opts) {
  const body = readUnreleased(changelog);
  if (body === null)
    throw new Error('No "## [Unreleased]" section in CHANGELOG.md.');
  const unreleased = `## [Unreleased](${opts.repoUrl}/compare/v${opts.version}...HEAD)\n\n_Nothing yet._\n\n---\n\n`;
  return changelog.replace(
    UNRELEASED_RE,
    () => `${unreleased}${versionHeading(opts)}\n\n${body}\n\n---\n`,
  );
}

module.exports = { readUnreleased, cutRelease, versionHeading };
