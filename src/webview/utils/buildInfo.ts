/** Replaced at bundle time by esbuild `define` (scripts/build-webview.js). */
declare const __BUILD_DATE__: string | undefined;

/** Format an ISO timestamp as a short locale date; "unknown" if missing or invalid. */
export function formatBuildDate(iso: string | undefined | null): string {
  if (!iso) return "unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Build date of the running webview bundle, formatted for display. */
export function getBuildDate(): string {
  return formatBuildDate(
    typeof __BUILD_DATE__ === "undefined" ? undefined : __BUILD_DATE__,
  );
}

/** Replaced at bundle time with the installed versions (scripts/build-webview.js). */
declare const __FLOW_DEPS__: Record<string, string> | undefined;

/** A library listed in the About dialog, with the version the bundle was built from. */
export interface DependencyVersion {
  name: string;
  version: string;
}

/** Display name for each package the build script reads, in display order. */
const ABOUT_DEPENDENCIES: readonly { pkg: string; name: string }[] = [
  { pkg: "@tiptap/core", name: "TipTap" },
  { pkg: "mermaid", name: "Mermaid" },
  { pkg: "highlight.js", name: "highlight.js" },
  { pkg: "lowlight", name: "lowlight" },
];

/**
 * Versions of the main editor libraries, read from node_modules at build
 * time. "unknown" when the bundle was built without the injection (Jest,
 * test harnesses).
 */
export function getDependencyVersions(): DependencyVersion[] {
  const injected =
    typeof __FLOW_DEPS__ === "undefined" || !__FLOW_DEPS__ ? {} : __FLOW_DEPS__;
  return ABOUT_DEPENDENCIES.map(({ pkg, name }) => ({
    name,
    version: injected[pkg] || "unknown",
  }));
}
