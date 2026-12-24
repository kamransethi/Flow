/**
 * One id sequence per host round trip that several webview callers share
 * (the slash-command file picker and the link dialog), so a reply can never
 * be claimed by the wrong caller.
 */

let fileSearchSeq = 0;
let dropSeq = 0;

/** Request id for SEARCH_FILES / FILE_SEARCH_RESULTS. */
export function nextFileSearchRequestId(): number {
  return ++fileSearchSeq;
}

/** Request id for RESOLVE_DROPPED_FILE / DROPPED_FILE_RESOLVED. */
export function nextDropRequestId(): number {
  return ++dropSeq;
}
