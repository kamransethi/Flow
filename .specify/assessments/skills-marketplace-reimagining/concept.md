# Concept: Skills Marketplace Reimagining

- **Slug**: skills-marketplace-reimagining
- **Created**: 2026-12-23
- **Recommended option**: Option A — Tabbed Marketplace

---

## Options

### Option A — Tabbed Marketplace
- **Sketch**: Three top-level tabs — **Best Skills** (curated leaderboard), **My Sources** (user-added GitHub repos), **Installed** (local management). A persistent category sidebar (8 categories from CSV) provides primary navigation within each tab. Data-native filters live in a collapsible right rail: Platform (multi-select), Vendor (searchable pills), Quality toggles (Maintained, Verified, No Anomalies), and Popularity/Momentum sliders. Skill cards show rank badge, category icon, platform badge, vendor pill, 3 key metrics (Popularity, Trust, Maintenance), and momentum/trending indicators. Detail panel slides in from right (shared shell pattern) with full metrics, group members, install command, and repo link. **Performance**: CSV loads once at startup (~50KB), cached in memory; tabs filter client-side — zero network calls after initial load.
- **Appetite**: medium (2–3 weeks)
- **Trade-offs**: Wins on IA clarity (tab = source, sidebar = category, rail = filters) and shared-shell compliance (detail panel, status bar). Sacrifices cross-source comparison — users can't see a skill from "My Sources" alongside "Best Skills" in one view. Rabbit hole: "Installed" tab needs local filesystem sync, which is a separate service.
- **Rabbit holes**: Local installed-skill detection and sync; source-addition flow for "My Sources" (GitHub repo validation, branch/tag selection); offline caching strategy for CSV.

### Option B — Unified Catalog
- **Sketch**: Single full-width catalog with **source badges** on every card (🏆 Best Skills, 📦 My Source, ✅ Installed). Top bar has Platform filter (3 pills, multi-select), Vendor filter (searchable combobox), and Sort dropdown (7 composite sorts from research). Category chips run horizontally below top bar. Quality toggles and sliders in a filter drawer (triggered by funnel icon). Skill cards are denser: rank, category, platform badge, vendor, 4 metrics (Popularity, Trust, Maintenance, Momentum), anomaly flag. Detail is a modal (not panel) to keep catalog visible. **Performance**: Same single CSV load; all filtering/sorting client-side; virtualized list for future scale.
- **Appetite**: medium (2–3 weeks)
- **Trade-offs**: Wins on cross-source comparison and power-user density. Sacrifices IA simplicity — three filter zones (top bar, chips, drawer) increase cognitive load. Modal detail breaks shared-shell panel pattern (spec 182 expects side panel). Rabbit hole: modal vs panel decision ripples to other marketplace views.
- **Rabbit holes**: Filter drawer state persistence; virtualization complexity if catalog grows beyond 500; modal accessibility and focus management.

### Option C — Hybrid Discovery
- **Sketch**: **Featured carousel** at top (Top 10, Trending Up, Hot badges — auto-rotating, pause on hover). Below: searchable catalog with **source selector** (dropdown: All / Best Skills / My Sources / Installed) that changes the dataset. Category sidebar on left (same 8 categories). Filter rail on right (same as Option A). Skill cards split: carousel cards are large (hero: rank, name, vendor, 3 metrics, install button); catalog cards are compact (rank, category icon, platform badge, 2 metrics). Detail panel (shared shell). **Performance**: Carousel pre-renders 10 cards; catalog virtualized; single CSV load.
- **Appetite**: large (4–6 weeks)
- **Trade-offs**: Wins on discovery (carousel surfaces gems) and flexibility (source selector = unified + tabbed hybrid). Sacrifices scope — carousel + selector + dual card designs = most UI surface. Rabbit hole: carousel algorithm (which badges, how often refresh) and selector UX (does "Installed" show local-only skills not in CSV?).
- **Rabbit holes**: Carousel content strategy and analytics; source selector edge cases (skills in multiple sources); dual card design system compliance.

---

## Recommendation

**Option A — Tabbed Marketplace** is recommended.

**Why it clears the bar:**
- **Load time <2s**: Single CSV load (~50KB), client-side filtering — eliminates the 30s per-skill CLI bottleneck entirely.
- **Data-native filters**: Category sidebar (Tier 1), Platform/Vendor/Quality rail (Tiers 1–3) map 1:1 to research's recommended filter priority.
- **Shared shell compliance**: Detail panel (not modal), status bar integration, cascade-layer CSS — matches spec 182.
- **Scope control**: Three tabs isolate concerns. "Installed" can ship later (Phase 2) without blocking Best Skills + My Sources.
- **User mental model**: Tab = where skills come from; Sidebar = what they do; Rail = how good they are. Matches how developers browse package registries (npm, VS Code Marketplace).

**Why not B**: Modal detail breaks spec 182; three filter zones = decision fatigue. **Why not C**: Carousel + dual cards + selector = 2× UI surface for marginal discovery gain; appetite exceeds "reimagining" scope.

---

## Out of Scope (for the recommended option)

- Paid skills, version compatibility, user ratings/reviews (from problem.md non-goals)
- Backend marketplace infrastructure / API (CSV remains source of truth)
- "Installed" tab local sync (deferred to Phase 2; Phase 1 ships Best Skills + My Sources only)
- Carousel/hero discovery surface (Option C)
- Cross-source unified comparison view (Option B)
- Real-time data freshness / scheduled CSV sync (future data-pipeline work)

---

## Assumptions to Validate

1. **CSV size stays <200KB** — client-side filtering scales to ~500 skills without virtualization.
2. **Best Skills CSV is static at load time** — no per-session fetch; refreshed via extension update or manual "Refresh" button.
3. **User-added sources (My Sources) are GitHub repos with a known manifest format** — skill discovery parses `flow-skills.json` or similar at repo root.
4. **Shared shell components (side panel, status bar, cascade layers) are stable** — no breaking changes during implementation.
5. **Category enum is fixed at 8 values** — no dynamic category creation from CSV.
6. **Install action = copy command to clipboard + open repo URL** — no in-extension install execution.