# Agent eval runs

`npm run eval:agent -- run` writes a timestamped folder here containing
`results.json`, `report.md` and `transcripts/` (the prompt, agent output and
timing for every trial). Read the transcripts before trusting a score; commit
only the runs worth keeping as evaluation evidence.
