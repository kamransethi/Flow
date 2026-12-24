# Frame acceptance — skills-marketplace-reimagining

Spec: specs/212-skills-marketplace-reimagining/spec.md
Mockup: specs/212-skills-marketplace-reimagining/mockup.html
Manifest: specs/212-skills-marketplace-reimagining/acceptance/skills-marketplace-reimagining.frames.json
Created: 2026-12-23

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| skills-best-skills | `src/webview/skills-panel/SkillsLibraryApp.tsx` `src/webview/skills-panel/FilterBar.tsx` `src/webview/skills-panel/skillsModel.ts` `src/webview/skills-panel/SkillCard.tsx` `src/webview/skills-panel/CategoryRail.tsx` `src/services/bestSkillsCatalog.ts` `src/services/skillCatalog.ts` | Shared shell header/search, tabbed Best Skills catalog with counts, data-backed filter rail, category navigation, real-data cards with Details then primary action, no-match state and polite counts | `npx playwright test src/__tests__/playwright/skills-panel.spec.ts` | | todo |
| skills-my-sources | `src/webview/skills-panel/SkillsLibraryApp.tsx` `src/webview/skills-panel/SourceDialogs.tsx` `src/webview/skills-panel/SkillCard.tsx` | Keep custom sources; Add source dialog; source rows with trust badges and red Remove; busy row, Undo status strip and empty state; shared cards for source skills | `npm test -- src/__tests__/webview/skills-panel/SkillsSourceDialogs.test.tsx` | | todo |
| skills-installed | `src/webview/skills-panel/InstalledView.tsx` `src/webview/skills-panel/SkillsLibraryApp.tsx` `src/webview/skills-panel/SkillCard.tsx` | Installed tab counts, update state and primary Update action; distinct empty installation and no-match states with matching actions | `npm test -- src/__tests__/webview/skills-panel/SkillsLibraryApp.test.tsx` | | todo |
| skills-detail — Skill details | `src/webview/skills-panel/SkillDetail.tsx` `src/webview/skills-panel/skills-panel.css` | Shared-shell detail panel/overlay with overview badges, metric bars, install command with Copy, facts, suite members, primary Install/Update last and focus return | `npx playwright test src/__tests__/playwright/skills-panel.spec.ts` | | todo |

## Required items

### skills-best-skills

- [ ] Shared shell header with brand, title, search, shortcut chip, clear and header actions
- [ ] Tabs: Best Skills, My Sources and Installed with counts and arrow-key navigation
- [ ] Best Skills tab with polite result count and live announcements
- [ ] Filter rail: sort, platform chips, vendor search, quality toggles and Clear filters
- [ ] Category sidebar and mobile category chips with per-category counts
- [ ] Skill cards with rank, 7-day delta, name, vendor, description, category, platform, tier and suite badge
- [ ] Metric bars for Popularity, Trust, Maintenance and Momentum
- [ ] Details secondary action followed by primary Install, Update or Installed action
- [ ] No-match empty state with Clear filters and Reset search

### skills-my-sources

- [ ] My Sources tab with source count, result count and Add source button
- [ ] Source rows with name, Verified or Unverified badge, repository, branch and skill count
- [ ] Remove as red text button with trash icon, row aria-busy while pending
- [ ] Persistent status strip with Undo after source removal or addition
- [ ] Skills from your sources grid using shared cards
- [ ] Empty state with Add source action and inline failure with Retry

### skills-installed

- [ ] Installed tab with installed count and update count
- [ ] Installed cards with Installed state, Update available state and primary Update action
- [ ] Empty installation state: No skills installed yet with Browse skills library
- [ ] Filtered no-match state: No skills match with Clear filters
- [ ] Result count and polite live announcements

### skills-detail — Skill details

- [ ] Detail header with name, rank, vendor, category, platform and close button
- [ ] Overview badges and description
- [ ] Metrics bars: WIS score, Popularity, Trust, Maintenance, Momentum, Buzz
- [ ] Install command with Copy command or platform-review fallback
- [ ] Details facts: rank, platform, vendor, category, installs, tier, 7-day change, source, repository
- [ ] Suite members section when part of a suite
- [ ] Open source or page, Copy command and primary Install or Update last
- [ ] Responsive side panel and overlay with close restoring focus
