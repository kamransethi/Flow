# Session handoffs

One file per session (spec 209), named `<YYYY-MM-DD>-<branch-slug>.md`. Write it on your branch before finishing — never directly on `develop`, and never edit an earlier fragment after merge. Free-form Markdown; make the first non-heading line a short summary because `npm run session:start` prints the three most recent fragments as file name plus that line.

Pruning is graduation: delete fragments once they are stale or absorbed into `STATE.md`, a spec or a fix (git history retains them). `harness/state/STATE.md` stays the curated live Now/Next view, edited on `develop` only. This README only keeps the folder in git.
