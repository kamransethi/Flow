# Skills Marketplace Reimagining — Research: Filters & Ranking Signals

**Source data:** `best-100.csv` (100 rows, LinklyAI best-skills leaderboard)
**Date:** 2026-12-23

---

## Current UI vs. Available Data

| Current Corporate Filters | Exist in Data? |
|---------------------------|----------------|
| Lifecycle (Beta/Stable/Deprecated) | ❌ No |
| Risk (Low/Medium/High) | ❌ No |
| Audience (Individual/Team/Enterprise) | ❌ No |

**Gap:** The current filters are *invented* categories with no data backing. The actual CSV contains rich, measurable signals that could power a far better marketplace.

---

## Available Fields Analysis

### 1. Identity & Provenance (High filter value)

| Field | Type | Filter Potential | Notes |
|-------|------|------------------|-------|
| `platform` | enum (3 values) | **High** — multi-platform toggle | skills.sh, clawhub, skillhub-cn |
| `vendor` | string (~20 unique) | **High** — vendor filter/pills | vercel-labs, microsoft, anthropics, etc. |
| `category` | enum (~8 values) | **High** — primary category nav | ai-agent, dev-programming, design-media, it-ops-security, etc. |
| `flags` | string (C, B, etc.) | **High** — trust badges | Certified, Beta, etc. — visual badges |
| `repo_url` | URL | Medium — "View Source" link | GitHub presence signal |

### 2. Popularity & Adoption (High filter + ranking value)

| Field | Type | Filter Potential | Ranking Signal |
|-------|------|------------------|----------------|
| `installs_skillssh` | integer | **High** — "Most Installed" sort, range filter | Primary adoption signal (skills.sh) |
| `downloads_clawhub` | integer | **High** — cross-platform popularity | Secondary adoption signal |
| `downloads_skillhub_cn` | integer | Medium — regional popularity | China market signal |
| `popularity` | float 0–1 | **High** — normalized popularity | Composite, platform-agnostic |
| `wis` (Weighted Interest Score) | float | **High** — "Trending" sort | Composite interest metric |

### 3. Quality & Health (High filter + ranking value)

| Field | Type | Filter Potential | Ranking Signal |
|-------|------|------------------|----------------|
| `maintenance` | float 0–1 | **High** — "Actively Maintained" filter | Recency/commit signal |
| `trust` | float 0–1 | **High** — "Verified/Trusted" filter | Security/reputation signal |
| `coverage` | float 0–1 | Medium — "Well Tested" filter | Test coverage proxy |
| `anomaly` | float 0–1 | **High (inverse)** — "Flag Anomalies" | Quality risk detector |
| `momentum` | float 0–1 | **High** — "Rising" sort | Growth velocity |
| `buzz` | float 0–1 | Medium — "Community Buzz" sort | Social/discussion signal |

### 4. Ecosystem & Relationships (Medium filter value)

| Field | Type | Filter Potential | Notes |
|-------|------|------------------|-------|
| `group_size` | integer | Medium — "Part of Suite" badge | >1 means related skills exist |
| `group_members` | pipe-separated | Low (display only) | Cross-sell / "You may also like" |
| `rank_change_7d` | integer (+/-) | **High** — "Trending Up/Down" badge | 7-day momentum indicator |

### 5. Utility (Low filter, high display value)

| Field | Type | Use Case |
|-------|------|----------|
| `rank` | 1–100 | Leaderboard position |
| `skill` / `skill_key` | string | Search, display, deep-link |
| `install` | string | One-click install command (copy button) |

---

## Recommended Marketplace Filters (Priority Order)

### Tier 1 — Primary Navigation (replace corporate filters)

1. **Category** (`category`) — 8 values, mutually exclusive, perfect for top-level tabs
2. **Platform** (`platform`) — 3 values, multi-select, source-of-truth filter
3. **Vendor** (`vendor`) — ~20 values, searchable pills, brand trust signal

### Tier 2 — Quality & Trust (replace Risk/Lifecycle)

4. **Maintenance** (`maintenance ≥ 0.7`) — "Actively Maintained" toggle
5. **Trust** (`trust ≥ 0.8`) — "Verified Publisher" toggle (maps to flags=C)
6. **Anomaly** (`anomaly < 0.3`) — "No Quality Flags" toggle (inverse filter)

### Tier 3 — Popularity & Momentum

7. **Popularity Range** (`popularity` slider 0–1) — "Popular" vs "Niche"
8. **Momentum** (`momentum ≥ 0.6`) — "Rising Fast" toggle
9. **Trending** (`rank_change_7d < 0`) — "Moving Up This Week" badge

### Tier 4 — Advanced / Power User

10. **Install Count Range** (`installs_skillssh` log-scale slider)
11. **Coverage** (`coverage ≥ 0.5`) — "Well Tested" toggle
12. **Part of Suite** (`group_size > 1`) — "Has Related Skills" toggle

---

## Recommended Ranking Signals (Sort Options)

| Sort Label | Primary Signal | Tie-Breaker | Use Case |
|------------|----------------|-------------|----------|
| **Trending** | `wis` (desc) | `momentum` (desc) | Default homepage sort |
| **Most Installed** | `installs_skillssh` (desc) | `popularity` (desc) | Proven adoption |
| **Rising Fast** | `momentum` (desc) | `rank_change_7d` (asc) | Discovery |
| **Highest Quality** | `trust` (desc) | `maintenance` (desc) | Enterprise/cautious users |
| **Best Maintained** | `maintenance` (desc) | `coverage` (desc) | Long-term projects |
| **Most Popular** | `popularity` (desc) | `wis` (desc) | General audience |
| **Leaderboard** | `rank` (asc) | — | Canonical ranking |

---

## Data-Derived Badges (Visual Trust Signals)

| Badge | Condition | Data Source |
|-------|-----------|-------------|
| 🏆 **Top 10** | `rank ≤ 10` | `rank` |
| 📈 **Trending Up** | `rank_change_7d < -5` | `rank_change_7d` |
| 🔥 **Hot** | `momentum ≥ 0.8` | `momentum` |
| ✅ **Verified** | `flags` contains 'C' | `flags` |
| 🛡 **Trusted** | `trust ≥ 0.85` | `trust` |
| 🔧 **Active** | `maintenance ≥ 0.8` | `maintenance` |
| 📦 **Suite** | `group_size > 1` | `group_size` |
| 🌟 **Popular** | `popularity ≥ 0.7` | `popularity` |

---

## Implementation Notes

### No New Data Needed
All recommended filters and sorts derive from existing CSV columns. No schema changes required.

### Composite Scores Already Exist
- `wis` = Weighted Interest Score (trending algorithm)
- `popularity` = normalized cross-platform adoption
- `momentum` = growth velocity
- `trust` + `maintenance` + `coverage` = quality triangle

### Anomaly as Negative Signal
`anomaly` is the only "lower is better" metric. Expose as "Hide flagged skills" toggle (default ON).

### Platform as Source Filter
Users may want "skills.sh only" (highest install counts) or "all platforms" (broadest catalog). Default: all.

### Vendor as Trust Proxy
`vendor` + `flags` + `trust` together form a publisher reputation model. Microsoft/Anthropic/Vercel skills inherently score higher on trust.

---

## What to Deprecate

| Current Filter | Reason | Replacement |
|----------------|--------|-------------|
| Lifecycle | No data, invented | `maintenance` + `flags` (Beta/Stable) |
| Risk | No data, invented | `trust` (inverse) + `anomaly` |
| Audience | No data, invented | `category` + `vendor` (enterprise vendors) |

---

## Next Steps

1. **Prototype filter UI** in mockup using real CSV values (category enum, vendor list, platform enum)
2. **Define sort defaults** per page: homepage=Trending, category=Most Installed, search=Relevance+Popularity
3. **Add badge system** to skill cards using the 8 badges above
4. **Wire "Install" button** to `install` command string (copy-to-clipboard + deep link)
5. **Consider pagination** — 100 skills fits single page, but future growth needs infinite scroll

---

## Risk / Open Questions

- **Data freshness:** CSV is a snapshot. Production needs API or scheduled sync.
- **China market:** `downloads_skillhub_cn` only relevant for CN users — geo-hide or separate view?
- **Group members:** `group_members` is pipe-separated string — parse for cross-sell carousel.
- **Flags enum:** Only 'C' and 'B' observed? Document full enum before building badge mapper.
- **Anomaly threshold:** What does `anomaly ≥ 0.5` actually mean? Need domain knowledge to set default toggle.

---

*Generated from best-100.csv schema analysis. No live data inspected — schema-only research.*