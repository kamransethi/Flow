# Docs-site screenshots and demo videos

Captures the `docs/site/` images and short looping videos from the
[flow-feature-tour](https://github.com/kamransethi/flow-feature-tour) workspace
in a real VS Code window. Nothing in the feature-tour checkout is modified:
every session copies it to a temporary folder first. Captures use VS Code's
`Default Dark Modern` theme with Flow's dark `cupertino-crisp` preset so the
media matches the dark docs site.

## Prerequisites

- `npm run build:debug` in the repository root.
- VS Code 1.95+ installed (set `FLOW_VSCODE_PATH` if discovery fails).
- The `flow-feature-tour` checkout beside the repository, or
  `FLOW_FEATURE_TOUR_ROOT` pointing at it.
- `ffmpeg` on `PATH` for WebP images and MP4 videos. Video capture uses
  `ffmpeg gdigrab`, so capture videos on Windows; screenshots work on every
  platform.

## Run

```bash
npm run docs:screenshots                       # everything
npm run docs:screenshots -- shots              # screenshots only
npm run docs:screenshots -- videos             # videos and posters only
npm run docs:screenshots -- shots graph        # only matching groups
npm run docs:screenshots -- videos writing     # one video
```

Screenshots are written to `docs/site/shots/` (used by the documentation
pages) and `docs/site/public/landing/` (used by the home page). Demo videos and
their posters live in `docs/site/public/landing/`.

Raw recordings and temp workspaces are gitignored or removed after each run.
Re-run a single group by name: `welcome`, `writing blocks`, `links and backlinks`,
`mermaid`, `bpmn`, `excalidraw`, `inline spreadsheet`, `forms`, `html outline`,
`office word`, `office presentation`, `office pdf`, `office spreadsheet`,
`agent review`, `graph`, `settings ai`, `video writing`, `video diagrams`,
`video office`.
