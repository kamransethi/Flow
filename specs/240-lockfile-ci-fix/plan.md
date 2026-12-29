# Implementation Plan: lockfile-ci-fix

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Regenerate `package-lock.json` with npm 10.9.4 `--package-lock-only`, which records the optional wasm and nested peer entries npm 10 `npm ci` expects, then verify against both npm 10 and npm 11.

## Architecture and contracts

- None; lockfile-only maintenance.

## Files and layers

- `package-lock.json`; no source or test files change. Verification is clean `npm ci` plus the full gate.

## Risks and out of scope

- Linux/macOS clean installs are re-verified by NAS/MacBook lanes; no direct dependency versions change.
