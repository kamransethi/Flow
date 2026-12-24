/**
 * Author: Flux Software
 *
 * Single source of truth for all application URLs.
 * Imported by both the extension host (src/) and the webview bundle (src/webview/).
 */

const REPO_BASE = "https://github.com/kamransethi/Flow";
const DOCS_SITE = "https://kamransethi.github.io/Flow";

export const URLS = {
  repo: REPO_BASE,
  releases: `${REPO_BASE}/releases`,
  docs: `${DOCS_SITE}/`,
  changelog: `${REPO_BASE}/blob/develop/CHANGELOG.md`,
  features: `${DOCS_SITE}/writing/toolbar.html`,
  issues: `${REPO_BASE}/issues`,
  discussions: `${REPO_BASE}/discussions`,
  aiFeatures: `${REPO_BASE}#ai-features`,
} as const;
