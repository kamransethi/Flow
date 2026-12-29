# 2026-12-29 — Canonical tool registry (spec 247)

One canonical registry (`src/shared/toolRegistry.ts` + capability modules)
now drives the CLI, MCP server, LM tools, `package.json` contributions and
the generated agent-tools docs page, with parity tests pinning stems,
descriptions, hints, schemas and waivers across surfaces. Kamran approved
the merge 2026-12-29 09:23 EST despite the execution-risk flag, with the
independent diff check's Mediums fixed before the RC: all write tools now
write atomically (temp + rename replace preserving mode/mtime guard;
temp + exclusive hard-link publish for `create_note`, which also returns
the documented `absolutePath`/`changed`/`mtimeMs`), LM explicit-path and
dry-run writes work without `graph.json` (regression-tested), and stale
`toolCatalog`/service-seam references were refreshed. Flow-review: no
Critical/High; Medium/Low findings fixed and re-confirmed. Full gate PASS
on branch HEAD `411018d` (883 Jest suites / 9660 tests, Playwright smoke,
E2E smoke, visual) and re-run on the final merged `develop` HEAD before
the SHITBOX relay push; docs build PASS. Nothing published, posted,
claimed or emailed; launch remains Kamran's decision. Residuals: rename
replace does not preserve ACLs/xattrs/Windows attributes, no-hard-link
filesystems use a non-atomic exclusive-create fallback, LM bare-name
writes still need `graph.json`, deploy keys for APPSERV/MacBook still
await Kamran.
