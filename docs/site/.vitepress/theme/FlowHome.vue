<script setup lang="ts">
import { withBase } from 'vitepress'
import InstallCommand from './InstallCommand.vue'

const img = (name: string): string => withBase(`/landing/${name}`)
const page = (path: string): string => withBase(path)

const facts = [
  { title: 'AI off by default', text: 'Nothing runs until you choose a connection.' },
  { title: 'Local and private', text: 'No telemetry. Your graph never leaves your machine.' },
  { title: 'Plain Markdown', text: 'Untouched blocks save exactly as loaded.' },
  { title: 'One command', text: 'Install or update on macOS, Windows or Linux.' },
]

const features = [
  {
    tag: 'Write',
    title: 'Rich WYSIWYG editing',
    text: 'Headings, tables, images, code, alerts and wikilinks. Type / for anything. Saving never rewrites what you did not edit.',
    img: 'slash-zoom.webp',
    pos: 'left bottom',
    alt: 'Slash menu with headings, quotes and callouts',
    link: '/docs/writing/writing',
  },
  {
    tag: 'Diagram',
    title: 'Drawings that live in the file',
    text: 'Mermaid, BPMN, OpenFlowKit and Excalidraw, embedded in the note or linked as files and edited in place.',
    img: 'drawing-zoom.webp',
    pos: '0 30%',
    alt: 'Excalidraw drawing embedded in a note',
    link: '/docs/diagrams/diagrams',
  },
  {
    tag: 'Calculate',
    title: 'Formula-aware spreadsheets',
    text: 'The estimate sits next to the narrative that explains it, with formulas, styles and multiple sheets.',
    img: 'sheet-zoom.webp',
    pos: '0 26%',
    alt: 'Spreadsheet embedded next to the narrative',
    link: '/docs/diagrams/office-files',
  },
  {
    tag: 'Link',
    title: 'Wikilinks that stay healthy',
    text: 'Link notes by name. Broken links are flagged before anyone follows them, and renames repair references for you.',
    img: 'links-zoom.webp',
    pos: 'left 40%',
    alt: 'A note with wikilinks, including one to a note that does not exist yet',
    link: '/docs/writing/writing#links-and-wiki-links',
  },
  {
    tag: 'Connect',
    title: 'A local knowledge graph',
    text: 'Every note, link and tag becomes a graph your AI agent can query through the editor’s own tools.',
    img: 'graph.webp',
    pos: 'center',
    alt: 'Knowledge graph of notes and tags with a missing-note node',
    link: '/docs/knowledge/knowledge-and-views',
  },
  {
    tag: 'Publish',
    title: 'Git, export and presenting',
    text: 'Commit and push from the toolbar, export to Word and PDF, and present straight from any note.',
    img: 'present-zoom.webp',
    pos: 'center top',
    alt: 'A note presented as slides',
    link: '/docs/knowledge/knowledge-and-views',
  },
]

const steps = [
  {
    title: 'Write the intent',
    text: 'The problem, goals and requirements in plain Markdown, with tables and diagrams where they help.',
  },
  {
    title: 'Give agents context',
    text: 'Links, tags and properties turn your notes into a graph agents query instead of guessing.',
  },
  {
    title: 'Let your agent work',
    text: 'Flow hands off to Copilot or OpenCode, the agent your editor already has. It does not run a competing one.',
  },
  {
    title: 'Approve what changed',
    text: 'Changed blocks are marked in the document. Accept or revert each one. Nothing is final until you do.',
  },
]

const docs = [
  {
    title: 'Start here',
    text: 'What Flow is, how to install it and your first Markdown file.',
    link: '/docs/start/get-started',
  },
  {
    title: 'Writing',
    text: 'Toolbar, slash menu, tables, images, links, properties and save fidelity.',
    link: '/docs/writing/writing',
  },
  {
    title: 'Diagrams & visuals',
    text: 'Mermaid, BPMN, OpenFlowKit, drawings, Draw.io and spreadsheets.',
    link: '/docs/diagrams/diagrams',
  },
  {
    title: 'AI & agents',
    text: 'Connections, writing actions, reviewing agent changes and skills.',
    link: '/docs/ai/ai',
  },
  {
    title: 'Views & knowledge',
    text: 'Sidebar, properties, presentation mode, the graph and link health.',
    link: '/docs/knowledge/knowledge-and-views',
  },
  {
    title: 'Integrations & reference',
    text: 'Git, export, import, Language Model tools, settings and privacy.',
    link: '/docs/integrations/git-and-export',
  },
]
</script>

<template>
  <div class="fx">
    <section class="fx-hero">
      <div class="fx-hero-in">
        <div class="fx-hero-copy">
          <div class="fx-badge">Open source · Visual Markdown for VS Code</div>
          <h1>Write in Markdown.<br><em>Think in graphs.</em></h1>
          <p class="fx-lede">
            Flow is a visual Markdown workspace for VS Code. Write with tables, diagrams and
            spreadsheets, turn your notes into a local knowledge graph, and let your AI agent work
            from it — while you approve every change.
          </p>
          <InstallCommand />
          <div class="fx-hero-links">
            <a class="fx-btn fx-btn-light" :href="page('/docs/')">Read the docs</a>
            <a class="fx-btn fx-btn-ghost" href="#features">See what’s inside</a>
          </div>
        </div>
        <div class="fx-hero-shot">
          <div class="fx-window">
            <div class="fx-window-bar">
              <span class="fx-dots" aria-hidden="true"><i></i><i></i><i></i></span>
              <span class="fx-window-title">Requirements.md — Flow</span>
            </div>
            <img
              :src="img('hero.webp')"
              width="2000"
              height="1197"
              alt="The Flow editor in VS Code: a requirements note with an alert, colour cards, a flow diagram and a scope table, next to the file explorer and outline"
            />
          </div>
        </div>
      </div>
      <ul class="fx-facts">
        <li v-for="f in facts" :key="f.title">
          <b>{{ f.title }}</b>
          <span>{{ f.text }}</span>
        </li>
      </ul>
    </section>

    <section id="features" class="fx-section">
      <div class="fx-section-head">
        <div class="fx-kicker">What you get</div>
        <h2>One workspace for the whole document, <em>not just the text.</em></h2>
        <p>
          Real editing, real files and real diagrams, all inside the editor you already use. Your
          documents stay plain Markdown in your repository.
        </p>
      </div>
      <div class="fx-features">
        <a v-for="f in features" :key="f.title" class="fx-feature" :href="page(f.link)">
          <div class="fx-feature-img">
            <img :src="img(f.img)" :alt="f.alt" :style="{ objectPosition: f.pos }" loading="lazy" />
          </div>
          <div class="fx-feature-copy">
            <div class="fx-tag">{{ f.tag }}</div>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
          </div>
        </a>
      </div>
    </section>

    <section class="fx-section fx-how">
      <div class="fx-how-in">
        <div class="fx-how-shot">
          <div class="fx-window">
            <div class="fx-window-bar">
              <span class="fx-dots" aria-hidden="true"><i></i><i></i><i></i></span>
              <span class="fx-window-title">An agent edited this note</span>
            </div>
            <img
              :src="img('review-zoom.webp')"
              width="1872"
              height="1260"
              loading="lazy"
              alt="An agent rewrote a paragraph and added a section; changed blocks are highlighted with Open diff, Revert all and Accept all buttons"
            />
          </div>
        </div>
        <div class="fx-how-copy">
          <div class="fx-kicker">How Flow fits your work</div>
          <h2>From a rough idea to an approved change, <em>with a person at every gate.</em></h2>
          <ol class="fx-steps">
            <li v-for="(s, i) in steps" :key="s.title" :class="{ hi: i === 3 }">
              <span class="fx-step-num">{{ i + 1 }}</span>
              <div>
                <h3>{{ s.title }}</h3>
                <p>{{ s.text }}</p>
              </div>
            </li>
          </ol>
        </div>
      </div>
    </section>

    <section class="fx-section">
      <div class="fx-section-head">
        <div class="fx-kicker">Documentation</div>
        <h2>Learn Flow, <em>one Markdown file at a time.</em></h2>
        <p>
          Install the app, write with the editor, then connect the graph, your agent and your
          repository.
        </p>
      </div>
      <div class="fx-docs-grid">
        <a v-for="d in docs" :key="d.title" class="fx-doc-card" :href="page(d.link)">
          <b>{{ d.title }}</b>
          <span>{{ d.text }}</span>
        </a>
      </div>
      <p class="fx-docs-all"><a :href="page('/docs/')">Browse all documentation →</a></p>
    </section>

    <section id="download" class="fx-download">
      <div class="fx-download-in">
        <div class="fx-download-copy">
          <div class="fx-kicker light">Get started</div>
          <h2>Install Flow in one command.</h2>
          <p>
            Then open any Markdown file. It opens in Flow, with tables, diagrams, properties and
            the graph ready to go.
          </p>
        </div>
        <InstallCommand />
      </div>
      <div class="fx-download-alt">
        <a :href="page('/downloads/latest.vsix')" download>Download the .vsix</a>
        <span aria-hidden="true">·</span>
        <a :href="page('/docs/start/get-started#install')">Installation guide</a>
        <span aria-hidden="true">·</span>
        <a :href="page('/releases/')">What’s new</a>
      </div>
    </section>

    <footer class="fx-footer">
      <div class="fx-footer-in">
        <div>
          <b>Flow</b>
          <span>A visual Markdown workspace for VS Code.</span>
        </div>
        <nav aria-label="Footer">
          <a :href="page('/docs/')">Docs</a>
          <a :href="page('/docs/start/get-started#install')">Install</a>
          <a :href="page('/releases/')">Releases</a>
          <a href="https://github.com/kamransethi/Flow" target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.fx {
  --fx-blue: #2997ff;
  --fx-blue-deep: #0071e3;
  --fx-ink: #f5f5f7;
  --fx-body: #a1a1a6;
  --fx-mute: #86868b;
  --fx-line: rgba(255, 255, 255, 0.12);
  --fx-soft: #1d1d1f;
  --fx-elev: #2c2c2e;
  color: var(--fx-body);
}
:where(.fx) :where(h1, h2, h3, p, ol, ul) {
  margin: 0;
  padding: 0;
  border: 0;
}
:where(.fx) :where(a) {
  text-decoration: none;
}

/* Hero */
.fx-hero {
  position: relative;
  overflow: hidden;
  margin-top: calc(var(--vp-nav-height) * -1);
  padding: calc(var(--vp-nav-height) + 84px) 24px 0;
  background:
    radial-gradient(900px 480px at 85% 0%, rgba(41, 151, 255, 0.22), transparent 60%),
    radial-gradient(700px 420px at 0% 30%, rgba(0, 113, 227, 0.18), transparent 65%),
    #000;
  color: #f5f5f7;
}
.fx-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: radial-gradient(rgba(255, 255, 255, 0.07) 1px, transparent 1px);
  background-size: 22px 22px;
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.8), transparent 78%);
  pointer-events: none;
}
.fx-hero-in {
  position: relative;
  z-index: 1;
  max-width: 1180px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 56px;
  align-items: center;
  padding-bottom: 72px;
}
.fx-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 13px;
  font-weight: 600;
  color: #f5f5f7;
}
.fx-badge::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #30d158;
}
.fx-hero h1 {
  margin-top: 22px;
  font-size: 62px;
  line-height: 1.02;
  font-weight: 700;
  letter-spacing: -0.04em;
  color: #f5f5f7;
}
.fx-hero h1 em {
  font-style: normal;
  color: #2997ff;
}
.fx-lede {
  margin-top: 20px;
  margin-bottom: 28px;
  max-width: 560px;
  font-size: 18px;
  line-height: 1.6;
  color: #a1a1a6;
}
.fx-hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}
.fx-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 700;
  transition: background 0.15s, transform 0.15s;
}
.fx-btn:hover {
  transform: translateY(-1px);
}
.fx-btn-light {
  background: var(--fx-blue-deep);
  color: #fff;
}
.fx-btn-light:hover {
  background: #147ce5;
}
.fx-btn-ghost {
  background: rgba(255, 255, 255, 0.06);
  color: #f5f5f7;
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.fx-btn-ghost:hover {
  background: rgba(255, 255, 255, 0.12);
}

/* Hero screenshot */
.fx-hero-shot {
  min-width: 0;
}
.fx-window {
  overflow: hidden;
  border-radius: 16px;
  background: #1d1d1f;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 34px 80px -26px rgba(0, 0, 0, 0.85), 0 6px 18px rgba(0, 0, 0, 0.4);
}
.fx-window-bar {
  position: relative;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 12px;
  background: linear-gradient(#2c2c2e, #242426);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 11px;
  color: #a1a1a6;
}
.fx-dots {
  position: absolute;
  left: 12px;
  display: flex;
  gap: 6px;
}
.fx-dots i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #ff5f57;
}
.fx-dots i:nth-child(2) {
  background: #febc2e;
}
.fx-dots i:nth-child(3) {
  background: #28c840;
}
.fx-window-title {
  max-width: 78%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fx-window img {
  display: block;
  width: 100%;
  height: auto;
}

/* Facts strip */
.fx-facts {
  position: relative;
  z-index: 1;
  max-width: 1180px;
  margin: 0 auto;
  padding: 26px 0 30px;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 24px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}
.fx-facts li {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.fx-facts b {
  font-size: 15px;
  color: #f5f5f7;
}
.fx-facts span {
  font-size: 13.5px;
  line-height: 1.5;
  color: #a1a1a6;
}

/* Sections */
.fx-section {
  max-width: 1180px;
  margin: 0 auto;
  padding: 96px 24px 0;
}
.fx-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--fx-blue);
}
.fx-kicker::before {
  content: '';
  width: 20px;
  height: 2px;
  border-radius: 2px;
  background: currentColor;
}
.fx-kicker.light {
  color: #2997ff;
}
.fx-section-head h2,
.fx-how h2,
.fx-download h2 {
  margin-top: 12px;
  max-width: 760px;
  font-size: 38px;
  line-height: 1.12;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--fx-ink);
}
.fx-section-head h2 em,
.fx-how h2 em {
  font-style: normal;
  color: var(--fx-blue);
}
.fx-section-head p {
  margin-top: 14px;
  max-width: 620px;
  font-size: 16.5px;
  line-height: 1.6;
  color: var(--fx-body);
}

/* Feature grid */
.fx-features {
  margin-top: 38px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}
.fx-feature {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 18px;
  background: var(--fx-soft);
  border: 1px solid var(--fx-line);
  transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
}
.fx-feature:hover {
  border-color: rgba(41, 151, 255, 0.55);
  box-shadow: 0 22px 44px -22px rgba(0, 0, 0, 0.9);
  transform: translateY(-2px);
}
.fx-feature-img {
  height: 190px;
  overflow: hidden;
  background: #000;
  border-bottom: 1px solid var(--fx-line);
}
.fx-feature-img img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.35s;
}
.fx-feature:hover .fx-feature-img img {
  transform: scale(1.03);
}
.fx-feature-copy {
  padding: 18px 20px 20px;
}
.fx-tag {
  margin-bottom: 4px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--fx-blue);
}
.fx-feature h3,
.fx-steps h3 {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--fx-ink);
}
.fx-feature p,
.fx-steps p {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.55;
  color: var(--fx-body);
}

/* How it works */
.fx-how {
  padding-top: 104px;
}
.fx-how-in {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 48px;
  align-items: center;
  padding: 44px;
  border-radius: 24px;
  background: var(--fx-soft);
  border: 1px solid var(--fx-line);
}
.fx-how h2 {
  font-size: 31px;
}
.fx-steps {
  margin-top: 24px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.fx-steps li {
  display: flex;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--fx-elev);
  border: 1px solid var(--fx-line);
}
.fx-steps li.hi {
  border-color: rgba(41, 151, 255, 0.6);
  box-shadow: 0 0 0 3px rgba(41, 151, 255, 0.16);
}
.fx-step-num {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 800;
  background: var(--fx-blue);
  color: #fff;
}

/* Docs cards */
.fx-docs-grid {
  margin-top: 34px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.fx-doc-card {
  display: block;
  padding: 20px 22px;
  border-radius: 16px;
  background: var(--fx-soft);
  border: 1px solid var(--fx-line);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.fx-doc-card:hover {
  border-color: rgba(41, 151, 255, 0.55);
  box-shadow: 0 16px 34px -22px rgba(0, 0, 0, 0.9);
}
.fx-doc-card b {
  display: block;
  font-size: 16px;
  color: var(--fx-ink);
}
.fx-doc-card span {
  display: block;
  margin-top: 5px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--fx-body);
}
.fx-docs-all {
  margin-top: 22px;
  font-size: 14.5px;
  font-weight: 600;
}
.fx-docs-all a {
  color: var(--fx-blue);
}
.fx-docs-all a:hover {
  text-decoration: underline;
}

/* Download */
.fx-download {
  margin: 102px 24px 0;
  padding: 48px 52px;
  border-radius: 26px;
  background:
    radial-gradient(620px 320px at 92% 0%, rgba(41, 151, 255, 0.22), transparent 65%),
    linear-gradient(135deg, #1d1d1f 0%, #111113 100%);
  border: 1px solid var(--fx-line);
  box-shadow: 0 34px 70px -34px rgba(0, 0, 0, 0.85);
}
.fx-download-in {
  max-width: 1080px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 44px;
  align-items: center;
}
.fx-download h2 {
  color: #f5f5f7;
  font-size: 34px;
}
.fx-download-copy p {
  margin-top: 12px;
  max-width: 440px;
  font-size: 16px;
  line-height: 1.6;
  color: #a1a1a6;
}
.fx-download-alt {
  max-width: 1080px;
  margin: 26px auto 0;
  padding-top: 20px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13.5px;
  color: #86868b;
}
.fx-download-alt a {
  color: #f5f5f7;
  font-weight: 600;
}
.fx-download-alt a:hover {
  text-decoration: underline;
}

/* Footer */
.fx-footer {
  margin-top: 88px;
  padding: 34px 24px 40px;
  border-top: 1px solid var(--fx-line);
}
.fx-footer-in {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  color: var(--fx-mute);
}
.fx-footer-in > div {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: baseline;
}
.fx-footer-in b {
  font-size: 16px;
  color: var(--fx-ink);
}
.fx-footer nav {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
}
.fx-footer nav a {
  font-weight: 600;
  color: var(--fx-body);
}
.fx-footer nav a:hover {
  color: var(--fx-blue);
}

@media (prefers-reduced-motion: reduce) {
  .fx-btn,
  .fx-feature,
  .fx-feature-img img {
    transition: none;
  }
  .fx-btn:hover,
  .fx-feature:hover,
  .fx-feature:hover .fx-feature-img img {
    transform: none;
  }
}

@media (max-width: 1040px) {
  .fx-hero-in,
  .fx-how-in,
  .fx-download-in {
    grid-template-columns: minmax(0, 1fr);
  }
  .fx-hero-in {
    gap: 40px;
  }
  .fx-features,
  .fx-docs-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .fx-facts {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 680px) {
  .fx-hero {
    padding-top: calc(var(--vp-nav-height) + 56px);
  }
  .fx-hero h1 {
    font-size: 43px;
  }
  .fx-section-head h2,
  .fx-how h2,
  .fx-download h2 {
    font-size: 27px;
  }
  .fx-section {
    padding-top: 74px;
  }
  .fx-features,
  .fx-docs-grid,
  .fx-facts {
    grid-template-columns: minmax(0, 1fr);
  }
  .fx-feature-img {
    height: 200px;
  }
  .fx-how-in {
    padding: 24px 18px;
  }
  .fx-download {
    margin-top: 76px;
    padding: 32px 22px;
  }
}
</style>
