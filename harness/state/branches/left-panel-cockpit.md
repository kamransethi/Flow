# Branch note — left-panel-cockpit (spec 267)

- Owner machine: MacBook Pro; branch `left-panel-cockpit` based on `origin/develop` `15e721d`.
- Pushed commits: scaffold `f253a06` (synced onto fresh develop by Kamran), implementation + acceptance refresh at HEAD (see `git log origin/develop..HEAD`).
- State: slice 1 implemented, focused Jest/Playwright/visual/E2E green, docs/ADR/walkthrough/CHANGELOG updated, acceptance evidence refreshed for specs 237/238; awaiting flow-review and serial finish token / gate on fresh develop.
- Coordination: Share work untouched in `ShareCard.tsx`; the separate `home-share-flag` branch (spec 266) still modifies `homeSources.ts`/`homeSnapshot.ts`/`flowHome.ts` — when it merges, keep both its `shareEnabled` gating and this branch's tier-1 badge/Inbox/Pipeline changes (drop its old share-based `readHomeBadge` gating in favour of tier-1 only).
- No publish; no CREDENTIALS.env/env read.
