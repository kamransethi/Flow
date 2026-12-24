---
id: "0015"
title: "Product identity and workspace"
status: active
date: "2026-10-27"
---

# ADR 0015 — Product identity and workspace

## Rule

Visible product names and the workspace folder name come from `src/shared/productIdentity.ts` (`PRODUCT`). No other file spells them out. The per-workspace folder is `.flow`.

## Enforcement

Tests cover `PRODUCT` values and workspace-folder exclusion from indexing.

## Why

Renaming the product previously touched dozens of strings, while a fixed workspace folder keeps graph, cache and MCP paths predictable. Reading the values from one shared module keeps the host, webviews and MCP server in step.

## Consequences

- `src/shared/productIdentity.ts` is importable by the host, webviews and the MCP server.
- Workspace-scoped data lives under `.flow`; indexing skips it.
