# Merge-queue optimizations — SHITBOX, branch `merge-queue-optimizations`

Spec 263 (`specs/263-merge-queue`) records the Flow harness slice for merge-queue optimizations: shared `riskTiers`/`affectedTests` mapping in `harness/config/validation.json`, affected-test selector, deterministic Jest shard runner, pre-warm helper and risk-tier CLI with unit tests; independent review is in `specs/263-merge-queue/review.md`.

- **Integration**: merged fresh `origin/develop` (`530d32c`) with no conflicts; renumbered the provisional spec folder from `specs/003-merge-queue` to `specs/263-merge-queue` and updated its tracked references and test fixture path.
- **Finish lane (SHITBOX)**: full `npm run gate` on the merged tree, serial merge to `develop`, cost row and push; launch held (no publish, post, claim, email, version bump, `.env`/`CREDENTIALS.env` read or force-push).
- **Residuals**: full Playwright/E2E and release/publish were not run on the lane branch before finish; harness review records the dynamic-require fallback and manual gate-shard failure-exit smoke as residual risks.
