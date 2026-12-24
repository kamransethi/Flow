/**
 * Calendar (date-based) versioning helpers, shared by scripts/release.mjs and
 * scripts/package.js.
 *
 * Version format: `YYYY.M.DNN` (e.g. `2026.9.1601` for the first build on
 * September 16, 2026, using the local calendar date). `NN` is a two-digit,
 * same-day build counter. This is
 * still a fully valid three-part semver (MAJOR.MINOR.PATCH), so `vsce`/VS Code
 * accept it and the extension's own `isNewer()` version comparator — which just
 * compares three dot-separated integers — needs no changes to understand it.
 *
 * Collision handling: if a release already exists for today's date, the next
 * same-day build number is tried. The next calendar day is used only after all
 * same-day candidates checked by the caller are taken.
 */

/** Formats a Date using the local calendar date as `YYYY.M.DNN`. */
export function formatDateVersion(date, buildNumber = 1) {
  const day = date.getDate();
  const counter = String(buildNumber).padStart(2, '0');
  return `${date.getFullYear()}.${date.getMonth() + 1}.${day}${counter}`;
}

/** Parses a `YYYY.M.DNN` (or legacy `YYYY.M.D`) version string into a UTC Date. */
export function parseDateVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d{1,2})(\d{2})?$/.exec(version);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date;
}

function nextDay(date) {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return next;
}

/**
 * Computes the next available date-based version, starting from `today` and
 * incrementing the same-day build counter until `isTaken` reports the
 * candidate is free. If every counter up to 99 is taken, the next calendar
 * day is tried.
 *
 * @param {Date} today - Local date to start from.
 * @param {(version: string) => boolean} isTaken - returns true if a version is already used.
 */
export function nextAvailableDateVersion(today, isTaken) {
  let candidate = today;
  let buildNumber = 1;
  let version = formatDateVersion(candidate, buildNumber);
  while (isTaken(version)) {
    buildNumber += 1;
    if (buildNumber > 99) {
      candidate = nextDay(candidate);
      buildNumber = 1;
    }
    version = formatDateVersion(candidate, buildNumber);
  }
  return version;
}
