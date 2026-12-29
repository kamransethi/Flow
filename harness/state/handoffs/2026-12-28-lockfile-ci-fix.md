# 2026-12-28 — package-lock npm ci fix

Fixed the npm 10 `npm ci` lockfile failure reported by the NAS lane. Root cause: the lockfile had been regenerated/pruned by npm 11 on Windows, which omitted optional wasm and nested peer entries that npm 10's strict `npm ci` requires.

- Lockfile fix commit `f502c01` on `develop` (`specs/240-lockfile-ci-fix`, cost `cb83fd8`). `package.json` unchanged; zero version changes.
- Regenerated with `npm@10.9.4 install --package-lock-only` (Node `v24.12.0`). Added 7 entries: `@emnapi/core@1.11.3`, `@emnapi/runtime@1.11.3`, bundled nested `@emnapi/core@1.11.1` / `@emnapi/runtime@1.11.1` under `@tailwindcss/oxide-wasm32-wasi`, and `@docsearch/js` nested React 18 peers `@types/react@18.3.33`, `react@18.3.1`, `react-dom@18.3.1`. Also corrects lockfile root license `MIT` → `AGPL-3.0` and npm 10 peer metadata flags.
- Reproduction on Windows: npm 10 `ci` failed with EUSAGE missing those five direct lock entries; npm 11 tolerated it. After fix both `npx npm@10.9.4 ci --dry-run --ignore-scripts` and npm 11 `ci --dry-run --ignore-scripts` exit 0; clean `npm ci` on Windows (npm `11.6.2`, Node `v24.12.0`) passed in 3m (1567 packages).
- Full `npm run gate` green and stamped on `f502c01` (ran with `FLOW_JEST_WORKERS=4` after two isolated timing flakes in existing tests). Merged/pushed to `develop`; `package.json` unchanged.
- NAS/MacBook lanes: re-run Linux/macOS `npm ci` on `develop` after `f502c01` / `cb83fd8` (or later state commit); Linux/macOS green is not claimed until their evidence.
