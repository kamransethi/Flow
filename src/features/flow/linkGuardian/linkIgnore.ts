/**
 * The Link Guardian ignore list as the host sees it (spec 155): a matcher
 * built from `flow.linkGuardian.ignore`, cached per distinct
 * setting text. The setting is read only through `getExtensionConfig()`.
 */

import * as vscode from "vscode";
import {
  getExtensionConfig,
  onConfigChange,
} from "../../../config/extensionConfig";
import {
  createIgnoreMatcher,
  type IgnoreMatch,
  type IgnoreMatcher,
  type SkippedLine,
} from "../../../shared/ignorePatterns";

export interface LinkIgnoreChange {
  text: string;
  /** Lines of the new text that are not valid patterns. */
  skipped: SkippedLine[];
}

interface CachedMatcher {
  text: string;
  matcher: IgnoreMatcher;
}

let cached: CachedMatcher | undefined;

// The setting text, read once and kept current by a config listener:
// isLinkIgnored runs per file while indexing, and getExtensionConfig() reads
// every setting (plus a VS Code warning per resource-scoped read).
let ignoreText: string | undefined;
let textSubscription: vscode.Disposable | undefined;

function currentIgnoreText(): string {
  if (ignoreText === undefined) {
    ignoreText = getExtensionConfig().linkGuardianIgnore;
    textSubscription ??= onConfigChange((config) => {
      ignoreText = config.linkGuardianIgnore;
    });
  }
  return ignoreText;
}

/** Paths compare case-sensitively on Linux only. */
function caseInsensitive(): boolean {
  return process.platform !== "linux";
}

/** The matcher for the current setting text; rebuilt only when the text changes. */
export function getLinkIgnore(): IgnoreMatcher {
  const text = currentIgnoreText();
  if (!cached || cached.text !== text) {
    cached = {
      text,
      matcher: createIgnoreMatcher(text, {
        caseInsensitive: caseInsensitive(),
      }),
    };
  }
  return cached.matcher;
}

export function ignoreMatchFor(relPath: string): IgnoreMatch {
  return getLinkIgnore().match(relPath);
}

export function isLinkIgnored(relPath: string): boolean {
  return ignoreMatchFor(relPath).ignored;
}

/**
 * Calls `listener` once each time the ignore text actually changes, with the
 * lines the new text could not use (FR-014).
 */
export function onDidChangeLinkIgnore(
  listener: (change: LinkIgnoreChange) => void,
): vscode.Disposable {
  let last = getExtensionConfig().linkGuardianIgnore;
  return onConfigChange((config) => {
    if (config.linkGuardianIgnore === last) return;
    last = config.linkGuardianIgnore;
    ignoreText = last; // listener order is not guaranteed; refresh first
    listener({ text: last, skipped: getLinkIgnore().skipped });
  });
}
