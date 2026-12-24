# Harness feedback

One file per finished run (ADR 0029, spec 209), named `<YYYY-MM-DD>-<slug>.md` where the slug is the branch, wave id or spec slug (append `-2`, `-3` on a same-day same-slug collision). Each file holds exactly one markdown table row:

```
| YYYY-MM-DD | specs/<NNN>-<name> | one-line friction or none | optional proposed fix |
```

Its columns are `| Date | Spec | Friction | Proposed fix |`. Write the fragment before the final commit and gate: `feature:finish` refuses a dirty worktree, and a commit after the gate invalidates its stamp.

Never edit an earlier run's file. Repeated friction graduates into `STATE.md` Next or a fix spec; the only deletion is graduation — delete the fragment (git history retains it). When a change kills a recorded friction, the owning spec's `## Understanding` names that friction text, so search links the fix back to the row it closes. `npm run session:start` reads this folder in file-name order and prints the last three rows plus every check-id repeated across rows as a graduation candidate. This README only keeps the folder in git.
