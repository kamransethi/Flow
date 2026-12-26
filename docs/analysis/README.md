# Analysis — records and plans

Internal analysis and plans kept in the repo so they are not lost.

This folder is analysis, not agent guidance: `lint:docs` does not scan it, and
nothing here is a rule until it graduates into `AGENTS.md` or
`harness/docs/`.

| Doc | Question it answers |
| --- | --- |
| [self-healing-harness-analysis.md](self-healing-harness-analysis.md) | What ways exist, what the example session actually proved, and the honest viability verdict |
| [self-healing-harness-plan.md](self-healing-harness-plan.md) | What to do, in what order, what it costs, and what to refuse to build |
| [seo-analytics-and-growth.md](seo-analytics-and-growth.md) | What SEO, analytics and free-growth work exists, what is measured, and what to do next |
| [phase-1-growth-status.md](phase-1-growth-status.md) | What Phase 1 applied live on GitHub, what is draft/spec only, decisions awaiting Kamran, and next steps |
| [obsidian-alternative-in-vs-code-guide-draft.md](obsidian-alternative-in-vs-code-guide-draft.md) | Internal review draft of the first SEO comparison guide, with link and indexing plans |

The self-healing harness analysis and plan (2026-12-24) were written after
mining session `ses_d5badd0afffdH3Kt7YEFzd9w3D`
("Release readiness and beta feature flags": 481 messages, ~1,160 tool calls,
~4.2M input tokens, two releases, one rewrite of the release skill) and the
existing harness machinery in `harness/`.

## The verdict in five lines

1. A harness can be **self-aware in a bounded sense**: record what happened,
   surface it at the next start, enforce what repeated, measure what it cost.
2. It cannot be **self-healing in the strong sense**: "the process is wrong"
   is a judgment about intent, and there is no independent oracle to validate
   a harness that rewrites itself.
3. The loop that works is **human-gated**: friction → recorded row → repeated
   (digest flags it) → owner decides → fix spec → enforced check → row
   graduated. Every link of that chain already exists here and ran in the
   example session.
4. The three real risks are **diary rot** (rows nobody graduates),
   **guardrail inflation** (every check is future friction) and
   **introspection cost** (retrospectives are not free).
5. Improvement **moves failures left** — cheaper and earlier detection — it
   does not eliminate them: the improved release pipeline still failed twice
   after the long gate.
