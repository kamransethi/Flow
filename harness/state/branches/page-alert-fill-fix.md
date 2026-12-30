# Branch note — page-alert-fill-fix

- Branch `page-alert-fill-fix` from `origin/develop` `9bc9b1d`; spec `specs/258-page-alert-fill-fix` (residual from spec 257).
- Fix: alert node view wraps header/content in `.github-alert-card`; outer `.github-alert` stays the Page-view sheet segment, inner card owns tint fill, 3px hue border, radius and padding (same split as review-comment card).
- Tests/evidence: new Playwright `page-view-alerts.spec.ts` verifies NOTE/WARNING/CAUTION fill, hue border and containment across light/dark, 700/1280 widths and Page view on/off; eight viewed screenshots in `specs/258-page-alert-fill-fix/evidence/`.
- Review: `specs/258-page-alert-fill-fix/review.md` (no Medium+ findings; Low checklist/status timing resolved).
- Do not merge to `develop` or publish from this lane; `CREDENTIALS.env`/`.env` never read.
