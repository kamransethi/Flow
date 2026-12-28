# Requirements checklist: mcp-tool-hints

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] All 19 LM tools declare readOnly/destructive/idempotent/openWorld.
- [ ] All 23 MCP tools emit annotations in tools/list.
- [ ] Semantic search openWorld=false (local embeddings verified; model-fetch setup note recorded).
- [ ] Icon search openWorld=false (bundled catalogues, no network).
- [ ] fix_link/set_property/update_note destructive=true.
- [ ] create/append idempotent=false; add_tag/flow_link idempotent=true.
- [ ] attach_vault idempotent per D1 (false recommended); D2/D3 evidence in spec.
- [ ] No GitHub App, no badge, no publish; stale comments/ADR corrected.
- [ ] Generator --check green; package.json stays annotation-free (D2).
- [ ] Full gate + flow-review; serial finish; M8ven correction step recorded as separate post-release approval.
