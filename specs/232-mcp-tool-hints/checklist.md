# Requirements checklist: mcp-tool-hints

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [x] All 19 LM tools declare readOnly/destructive/idempotent/openWorld.
- [x] All 23 MCP tools emit annotations in tools/list.
- [x] Semantic search openWorld=false (local embeddings verified; model-fetch setup note recorded).
- [x] Icon search openWorld=false (bundled catalogues, no network).
- [x] fix_link/set_property/update_note destructive=true.
- [x] create/append idempotent=false; add_tag/flow_link idempotent=true.
- [x] attach_vault idempotent per D1 (false recommended); D2/D3 evidence in spec.
- [x] No GitHub App, no badge, no publish; stale comments/ADR corrected.
- [x] Generator --check green; package.json stays annotation-free (D2).
- [ ] Full gate + flow-review; serial finish; M8ven correction step recorded as separate post-release approval.
