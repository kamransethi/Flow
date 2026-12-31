<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { withBase } from 'vitepress'
import InstallCommand from './InstallCommand.vue'
import CopyCommand from './CopyCommand.vue'

const img = (name: string): string => withBase(`/landing/${name}`)
const page = (path: string): string => withBase(path)

const LINKS = {
  github: 'https://github.com/kamransethi/Flow',
  tour: 'https://github.com/kamransethi/flow-feature-tour',
  marketplace:
    'https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor',
  openVsx: 'https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor',
  license: 'https://github.com/kamransethi/Flow/blob/develop/LICENSE.md',
  contributing: 'https://github.com/kamransethi/Flow/blob/develop/CONTRIBUTING.md',
  security: 'https://github.com/kamransethi/Flow/blob/develop/SECURITY.md',
  discussions: 'https://github.com/kamransethi/Flow/discussions',
}

const reducedMotion = ref(false)
let motionQuery: MediaQueryList | null = null
const syncMotion = (): void => {
  reducedMotion.value = Boolean(motionQuery?.matches)
}
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncMotion()
  motionQuery.addEventListener('change', syncMotion)
})
onUnmounted(() => motionQuery?.removeEventListener('change', syncMotion))

const iconPaths: Record<string, string> = {
  download: 'M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  book: 'M4 5a2 2 0 0 1 2-2h6v18H6a2 2 0 0 1-2-2V5Zm8-2h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6',
  store: 'M4 9h16M5 9l1.5 10h11L19 9M8 9V6a4 4 0 0 1 8 0v3',
  terminal: 'M5 7l5 5-5 5m7 0h7',
  file: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v5h5',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
  diagram: 'M5 4h5v5H5zM14 4h5v5h-5zM9 15h6v5H9zM7.5 9v2.5h9V9M12 11.5V15',
  document: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 8h6M9 15h6',
  graph: 'M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm12 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM10.5 9.5 7.8 13m5.7-3.5L15 13',
  sparkle:
    'M12 3l1.8 4.8L18.5 9.5l-4.7 1.7L12 16l-1.8-4.8L5.5 9.5l4.7-1.7L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z',
  forms: 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h4',
  outline: 'M4 5h16v14H4zM8 5v14M11 9h6M11 13h5',
  shield: 'M12 3l7 3v5c0 4.5-2.9 8.2-7 10-4.1-1.8-7-5.5-7-10V6l7-3Zm-2.5 9 1.8 1.8 3.4-3.6',
  save: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 10 2 2 4-4',
  heart: 'M12 20s-7-4.3-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.7 12 20 12 20Z',
  window: 'M4 5h16v14H4zM4 9h16',
  git: 'M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm12-8a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM6 8v8m0-5c0-2 1-3 3-3h5c2 0 2 1 2 3',
  github:
    'M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.9c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7c-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7a3.9 3.9 0 0 1 1 2.7c0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9v2.8c0 .3.2.6.7.5A10 10 0 0 0 12 2Z',
}

const facts = [
  { title: 'Plain Markdown', text: 'Open notes in any editor.' },
  { title: 'Local & private', text: 'No telemetry, no account, no cloud service.' },
  { title: 'Open source', text: 'AGPL-3.0, developed in public on GitHub.' },
  { title: 'AI off by default', text: 'Nothing leaves your machine until you opt in.' },
]

const features = [
  {
    id: 'editor',
    tag: 'Editor',
    title: 'Edit Markdown as a formatted document',
    text: 'Headings, tables, alerts, code blocks, images and slash commands in a visual editor. Blocks you do not edit save as they were, so Git diffs stay small.',
    media: {
      kind: 'video',
      video: 'writing.mp4',
      poster: 'writing-poster.webp',
      alt: 'Typing in a Flow note, opening the slash menu and editing a table cell',
    },
    link: '/docs/writing/writing',
    linkLabel: 'Read the writing guide',
    wide: false,
  },
  {
    id: 'office',
    tag: 'Documents',
    title: 'Word, PDF and spreadsheets, inside VS Code',
    text: 'Read Word and PowerPoint in the Office viewer, annotate PDFs, edit Excel workbooks with formulas and mount CSV or XLSX sheets next to your notes.',
    media: {
      kind: 'images',
      images: [
        { src: 'office-word.webp', alt: 'Flow Office Viewer showing a Word document' },
        {
          src: 'inline-spreadsheet.webp',
          alt: 'A read-only spreadsheet block mounted inside a Flow note',
        },
      ],
    },
    link: '/docs/documents/office-files',
    linkLabel: 'Explore office files',
    wide: false,
  },
  {
    id: 'diagrams',
    tag: 'Diagrams',
    title: 'Diagrams stored as source files',
    text: 'Mermaid, BPMN, DMN, Excalidraw, OpenFlowKit, D2, Graphviz and Draw.io render inline. Edit the text or the visual model, then zoom and pan in a full-size viewer. Each diagram stays a text or JSON file in Git.',
    media: {
      kind: 'video',
      video: 'diagrams.mp4',
      poster: 'diagrams-poster.webp',
      alt: 'Opening a Mermaid diagram in Flow and zooming into the full-size diagram viewer',
    },
    link: '/docs/diagrams/diagrams',
    linkLabel: 'See all diagram formats',
    wide: true,
    flip: false,
  },
  {
    id: 'knowledge',
    tag: 'Connection',
    title: 'Wikilinks, backlinks and a knowledge graph',
    text: 'Follow links between notes, open the 2D or 3D graph, and let Link Guardian repair links when files move and flag broken links before you share.',
    media: {
      kind: 'image',
      src: 'graph-3d.webp',
      fallback: 'graph.webp',
      alt: 'The Flow knowledge graph showing connected notes and tags',
    },
    link: '/docs/knowledge/knowledge-and-views',
    linkLabel: 'Explore the graph and links',
    wide: false,
  },
  {
    id: 'ai',
    tag: 'AI & agents',
    title: 'Optional AI with block-by-block review',
    text: 'AI is off by default. Connect VS Code agents or a local Ollama model, give them Flow’s graph tools and review each external change block by block before accepting it.',
    media: {
      kind: 'image',
      src: 'agent-review.webp',
      alt: 'A Flow note with agent changes highlighted and a review bar offering Keep, Revert, Open diff, Keep all and Revert all',
    },
    link: '/docs/ai/ai',
    linkLabel: 'How AI works in Flow',
    wide: false,
  },
  {
    id: 'forms',
    tag: 'Forms & outlines',
    title: 'Live forms and editable HTML decks',
    text: 'Embed interactive forms stored as JSON, and open HTML pages or slide decks in Flow Outline to edit wording without touching markup. The preview renders the page beside your edits.',
    media: {
      kind: 'images',
      images: [
        { src: 'forms.webp', alt: 'An incident intake form embedded live inside a Flow note' },
        {
          src: 'outline.webp',
          alt: 'A quarterly business review HTML deck open in Flow Outline with fields and a live preview',
        },
      ],
    },
    link: '/docs/documents/forms-and-outlines',
    linkLabel: 'Forms and HTML outlines',
    wide: true,
    flip: true,
  },
]

const principles = [
  {
    icon: 'file',
    tone: 'blue',
    title: 'Files-first',
    text: 'Each note is a Markdown file in your workspace. Open it in any editor; no export step.',
  },
  {
    icon: 'git',
    tone: 'orange',
    title: 'Git-first',
    text: 'Diagrams, drawings, forms and spreadsheets are text or JSON files that diff and version beside your notes.',
  },
  {
    icon: 'save',
    tone: 'green',
    title: 'Save fidelity',
    text: 'Flow rewrites only the blocks you edit. Untouched fences, lists, HTML and line endings survive every save.',
  },
  {
    icon: 'shield',
    tone: 'purple',
    title: 'Local-first, private',
    text: 'The graph index stays on your machine. No telemetry, no account, no cloud dependency, and AI stays off until you choose a connection.',
  },
  {
    icon: 'heart',
    tone: 'red',
    title: 'Open source',
    text: 'AGPL-3.0. Read the code, fork it, report an issue or send a pull request.',
  },
  {
    icon: 'window',
    tone: 'blue',
    title: 'In your editor',
    text: 'Runs in VS Code beside your code and terminal, and works with the agent you already use.',
  },
]

const tourChapters = [
  { n: '01', name: 'Writing', text: 'Blocks, tables, links, backlinks and attachments' },
  { n: '02', name: 'Diagrams', text: 'Mermaid, OpenFlowKit, BPMN, DMN, Excalidraw, D2, Graphviz, Draw.io' },
  { n: '03', name: 'Office', text: 'Word, PowerPoint, PDF and Excel files' },
  { n: '04', name: 'Forms', text: 'A live incident intake form and designer' },
  { n: '05', name: 'Outlines', text: 'HTML decks and pages in Flow Outline' },
]

const installTabs = [
  {
    id: 'marketplace',
    label: 'VS Code Marketplace',
    icon: 'store',
    title: 'Flow Studio',
    note: 'VS Code 1.95+ · macOS, Windows and Linux',
    badge: 'Recommended',
    primary: { label: 'Open in Marketplace', href: LINKS.marketplace, external: true },
    detail: 'code --install-extension kamransethi.gpt-ai-markdown-editor',
    prompt: '>',
    detailNote:
      'VS Code installs updates automatically. You can also search for Flow Studio in the Extensions view.',
  },
  {
    id: 'openvsx',
    label: 'Open VSX',
    icon: 'download',
    title: 'Flow on Open VSX',
    note: 'VS Code-compatible editors that use the Open VSX registry',
    primary: { label: 'Open on Open VSX', href: LINKS.openVsx, external: true },
    detail: 'code --install-extension kamransethi.gpt-ai-markdown-editor',
    prompt: '>',
    detailNote:
      'Works in VS Code and other compatible editors such as VSCodium or Cursor when they use Open VSX.',
  },
  {
    id: 'script',
    label: 'Install script',
    icon: 'terminal',
    title: 'Install with one command',
    note: 'macOS, Windows and Linux · downloads the latest release',
    script: true,
  },
  {
    id: 'vsix',
    label: 'Manual .vsix',
    icon: 'file',
    title: 'Install from a file',
    note: 'Offline machines or a pinned version',
    primary: { label: 'Download latest .vsix', href: page('/downloads/latest.vsix'), download: true },
    detailNote:
      'Then run Extensions: Install from VSIX in VS Code. Older versions are on the Releases page.',
  },
]

const activeTab = ref(installTabs[0].id)
const activeInstall = (): (typeof installTabs)[number] =>
  installTabs.find((t) => t.id === activeTab.value) ?? installTabs[0]

const docs = [
  {
    title: 'Start here',
    text: 'Install Flow, open your first note and try the feature tour.',
    link: '/docs/start/get-started',
    icon: 'book',
    tone: 'blue',
  },
  {
    title: 'Writing',
    text: 'Toolbar, slash menu, tables, images, links, front matter and save fidelity.',
    link: '/docs/writing/writing',
    icon: 'document',
    tone: 'green',
  },
  {
    title: 'Diagrams & documents',
    text: 'Diagrams, Office viewers, spreadsheets, forms and HTML outlines.',
    link: '/docs/diagrams/diagrams',
    icon: 'diagram',
    tone: 'orange',
  },
  {
    title: 'AI & agents',
    text: 'Connections, writing actions, change review, skills, agent tools and the CLI.',
    link: '/docs/ai/ai',
    icon: 'sparkle',
    tone: 'purple',
  },
  {
    title: 'Knowledge & views',
    text: 'The 2D/3D graph, Link Guardian, search, presentation, themes and Flow Home.',
    link: '/docs/knowledge/knowledge-and-views',
    icon: 'graph',
    tone: 'blue',
  },
  {
    title: 'Reference',
    text: 'Settings, privacy, keyboard shortcuts, Git, import and export.',
    link: '/docs/reference/settings-and-privacy',
    icon: 'folder',
    tone: 'red',
  },
]
</script>

<template>
  <div class="fx">
    <section class="fx-hero">
      <svg
        class="fx-lines"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMaxYMin slice"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id="fxLineGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#64d2ff" stop-opacity=".15" />
            <stop offset=".45" stop-color="#7cc7ff" />
            <stop offset=".78" stop-color="#2997ff" />
            <stop offset="1" stop-color="#5e5ce6" stop-opacity=".25" />
          </linearGradient>
        </defs>
        <path style="--o: 0.2" d="M620,-10 C900,-30 1220,10 1460,90" />
        <path
          style="--o: 0.26"
          d="M760,-20 C980,40 1180,30 1330,120 C1430,180 1460,300 1445,470"
        />
        <path
          style="--o: 0.3"
          d="M860,-20 C1040,55 1210,55 1345,150 C1440,215 1465,340 1440,560"
        />
        <path
          style="--o: 0.24"
          d="M960,-20 C1110,70 1250,85 1360,190 C1445,270 1455,410 1425,650"
        />
        <path
          class="line-extra"
          style="--o: 0.2"
          d="M1060,-20 C1180,80 1290,120 1375,235 C1440,325 1440,480 1400,720"
        />
        <path
          class="line-extra"
          style="--o: 0.18"
          d="M700,90 C920,70 1120,95 1260,190 C1370,265 1410,390 1390,600"
        />
        <path
          style="--o: 0.22"
          d="M820,150 C1010,130 1170,165 1290,270 C1380,350 1405,500 1370,760"
        />
        <path
          class="line-extra"
          style="--o: 0.18"
          d="M900,-30 C1120,10 1320,70 1460,190"
        />
        <path
          class="pulse"
          d="M860,-20 C1040,55 1210,55 1345,150 C1440,215 1465,340 1440,560"
        />
        <path
          class="pulse d1"
          d="M960,-20 C1110,70 1250,85 1360,190 C1445,270 1455,410 1425,650"
        />
        <path
          class="pulse d2 line-extra"
          d="M760,-20 C980,40 1180,30 1330,120 C1430,180 1460,300 1445,470"
        />
        <path
          class="pulse d3"
          d="M820,150 C1010,130 1170,165 1290,270 C1380,350 1405,500 1370,760"
        />
      </svg>
      <div class="fx-hero-in">
        <a class="fx-badge" :href="LINKS.tour" target="_blank" rel="noreferrer">
          <span>New</span>
          <span class="fx-badge-text">Feature tour: five chapters in a sample workspace</span>
          <span aria-hidden="true">→</span>
        </a>
        <h1>
          <span class="fx-h1-line">Visual Markdown editing</span>
          <span class="fx-h1-line">for VS Code.</span>
        </h1>
        <p class="fx-lede">
          Flow is a WYSIWYG Markdown editor for VS Code. Write notes with tables, diagrams,
          documents and spreadsheets, connect them with a local knowledge graph, and give your
          agent workspace context. Files stay plain Markdown in Git.
        </p>
        <div class="fx-hero-actions">
          <a class="fx-btn fx-btn-primary" href="#download">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths.download" /></svg>
            Install Flow
          </a>
          <a class="fx-btn fx-btn-soft" :href="page('/docs/')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths.book" /></svg>
            Read the docs
          </a>
          <a class="fx-btn fx-btn-ghost" :href="LINKS.github" target="_blank" rel="noreferrer">
            <svg viewBox="0 0 24 24" aria-hidden="true" class="fx-filled">
              <path :d="iconPaths.github" />
            </svg>
            GitHub
          </a>
        </div>
        <p class="fx-hero-note">
          Also on Open VSX. Open source under AGPL-3.0, no account required.
        </p>
      </div>
    </section>

    <section class="fx-hero-stage" aria-label="Flow running the feature tour workspace in VS Code">
      <div class="fx-window">
        <div class="fx-window-bar">
          <span class="fx-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="fx-window-title">flow-feature-tour — Flow in VS Code</span>
        </div>
        <img
          :src="img('hero.webp')"
          width="2000"
          height="1210"
          alt="Flow in VS Code showing the Welcome to Flow feature tour note, its tour map, and the Properties outline panel"
        />
      </div>
    </section>

    <section class="fx-facts-wrap" aria-label="Flow at a glance">
      <ul class="fx-facts">
        <li v-for="f in facts" :key="f.title">
          <b>{{ f.title }}</b>
          <span>{{ f.text }}</span>
        </li>
      </ul>
    </section>

    <section id="features" class="fx-section">
      <div class="fx-section-head">
        <p class="fx-kicker">Features</p>
        <h2>Edit text, diagrams and documents in one editor.</h2>
        <p>
          Tables, diagrams, Office files and spreadsheets render and edit inside VS Code. Your
          documents stay plain Markdown in your repository.
        </p>
      </div>
      <div class="fx-features">
        <article
          v-for="f in features"
          :key="f.id"
          class="fx-feature"
          :class="{ 'is-wide': f.wide, 'is-flip': f.flip }"
        >
          <div class="fx-media">
            <template v-if="f.media.kind === 'video'">
              <img v-if="reducedMotion" :src="img(f.media.poster)" :alt="f.media.alt" />
              <video
                v-else
                autoplay
                loop
                muted
                playsinline
                preload="metadata"
                :poster="img(f.media.poster)"
                :aria-label="f.media.alt"
              >
                <source :src="img(f.media.video)" type="video/mp4" />
                <img :src="img(f.media.poster)" :alt="f.media.alt" />
              </video>
            </template>
            <template v-else-if="f.media.kind === 'images'">
              <div class="fx-media-pair">
                <img v-for="m in f.media.images" :key="m.src" :src="img(m.src)" :alt="m.alt" />
              </div>
            </template>
            <template v-else>
              <img :src="img(f.media.src)" :alt="f.media.alt" />
            </template>
          </div>
          <div class="fx-feature-copy">
            <p class="fx-tag">{{ f.tag }}</p>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
            <a class="fx-card-link" :href="page(f.link)">
              {{ f.linkLabel }} <span aria-hidden="true">→</span>
            </a>
          </div>
        </article>
      </div>
    </section>

    <section class="fx-section fx-tour">
      <div class="fx-tour-card">
        <div class="fx-tour-copy">
          <p class="fx-kicker">Try it yourself</p>
          <h2>Try it in a sample workspace.</h2>
          <p>
            Flow ships with a guided feature tour: five chapters of sample notes, diagrams and
            documents. Run <b>Flow: Open feature tour</b> from the Command Palette in VS Code, or
            clone the tour repository and open it as a workspace.
          </p>
          <div class="fx-tour-actions">
            <a class="fx-btn fx-btn-dark" :href="LINKS.tour" target="_blank" rel="noreferrer">
              Open the tour repository
              <span aria-hidden="true">→</span>
            </a>
            <a class="fx-inline-link" :href="page('/docs/start/feature-tour')">
              How the feature tour works
            </a>
          </div>
        </div>
        <ol class="fx-chapters">
          <li v-for="c in tourChapters" :key="c.n">
            <span class="fx-chapter-n">{{ c.n }}</span>
            <div>
              <b>{{ c.name }}</b>
              <span>{{ c.text }}</span>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <section id="principles" class="fx-section">
      <div class="fx-section-head">
        <p class="fx-kicker">Principles</p>
        <h2>Your notes stay plain files in your workspace.</h2>
      </div>
      <ul class="fx-principles">
        <li v-for="p in principles" :key="p.title">
          <span class="fx-principle-icon" :class="`tone-${p.tone}`">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths[p.icon]" /></svg>
          </span>
          <h3>{{ p.title }}</h3>
          <p>{{ p.text }}</p>
        </li>
      </ul>
    </section>

    <section id="download" class="fx-section">
      <div class="fx-section-head">
        <p class="fx-kicker">Get started</p>
        <h2>Install Flow in your editor.</h2>
        <p>Choose an install route. Every route installs the same extension.</p>
      </div>
      <div class="fx-dl">
        <div class="fx-dl-tabs" role="tablist" aria-label="Install options">
          <button
            v-for="t in installTabs"
            :key="t.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === t.id"
            :class="{ on: activeTab === t.id }"
            @click="activeTab = t.id"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths[t.icon]" /></svg>
            <span>{{ t.label }}</span>
          </button>
        </div>
        <div class="fx-dl-panel">
          <div class="fx-dl-head">
            <div class="fx-dl-title">
              <span class="fx-dl-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path :d="iconPaths[activeInstall().icon]" />
                </svg>
              </span>
              <div>
                <div class="fx-dl-title-row">
                  <h3>{{ activeInstall().title }}</h3>
                  <span v-if="activeInstall().badge" class="fx-pill">
                    {{ activeInstall().badge }}
                  </span>
                </div>
                <p>{{ activeInstall().note }}</p>
              </div>
            </div>
            <div class="fx-dl-actions">
              <a
                v-if="activeInstall().primary"
                class="fx-btn fx-btn-blue"
                :href="activeInstall().primary.href"
                :target="activeInstall().primary.external ? '_blank' : undefined"
                :rel="activeInstall().primary.external ? 'noreferrer' : undefined"
                :download="activeInstall().primary.download || undefined"
                :data-goatcounter-event="`install-${activeInstall().id}`"
              >
                {{ activeInstall().primary.label }}
              </a>
            </div>
          </div>
          <div class="fx-dl-detail">
            <InstallCommand v-if="activeInstall().script" />
            <template v-else>
              <CopyCommand
                v-if="activeInstall().detail"
                :command="activeInstall().detail"
                :prompt="activeInstall().prompt || '$'"
              />
              <p v-if="activeInstall().detailNote" class="fx-dl-note">
                {{ activeInstall().detailNote }}
              </p>
            </template>
          </div>
        </div>
      </div>
      <p class="fx-dl-routes">
        <span>Direct links:</span>
        <a
          :href="LINKS.marketplace"
          target="_blank"
          rel="noreferrer"
          data-goatcounter-event="install-marketplace"
          >VS Code Marketplace</a
        >
        <a
          :href="LINKS.openVsx"
          target="_blank"
          rel="noreferrer"
          data-goatcounter-event="install-openvsx"
          >Open VSX</a
        >
        <a
          :href="LINKS.github"
          target="_blank"
          rel="noreferrer"
          data-goatcounter-event="install-github"
          >GitHub repository</a
        >
        <a
          :href="page('/downloads/latest.vsix')"
          download
          data-goatcounter-event="install-vsix"
          >Download .vsix</a
        >
      </p>
      <p class="fx-dl-foot">
        <a :href="page('/releases/')">All releases</a>
        <span aria-hidden="true">·</span>
        <a :href="page('/docs/start/get-started#install')">Installation guide</a>
        <span aria-hidden="true">·</span>
        <a :href="page('/docs/start/feature-tour')">Open the feature tour</a>
      </p>
    </section>

    <section class="fx-section fx-open">
      <div class="fx-open-card">
        <div class="fx-open-copy">
          <p class="fx-kicker">Open source</p>
          <h2>Open source on GitHub.</h2>
          <p>
            Flow is licensed under AGPL-3.0. Follow development and report issues on GitHub. The
            feature tour is its own repository, so the examples on this site are the notes
            <b>Flow: Open feature tour</b> downloads.
          </p>
          <p>
            Flow is a community-maintained fork of the Markdown For Humans extension. It adds
            visual editing, Office viewers, spreadsheets, diagram workflows, graph tooling and
            agent integration.
          </p>
          <div class="fx-open-actions">
            <a class="fx-btn fx-btn-blue" :href="LINKS.github" target="_blank" rel="noreferrer">
              View on GitHub
            </a>
            <a
              class="fx-btn fx-btn-outline"
              :href="LINKS.contributing"
              target="_blank"
              rel="noreferrer"
            >
              Contributing
            </a>
            <a
              class="fx-btn fx-btn-outline"
              :href="LINKS.discussions"
              target="_blank"
              rel="noreferrer"
            >
              Discussions
            </a>
          </div>
        </div>
        <dl class="fx-stats">
          <div>
            <dt>AGPL-3.0</dt>
            <dd>free and open source</dd>
          </div>
          <div>
            <dt>19</dt>
            <dd>flow_* agent tools</dd>
          </div>
          <div>
            <dt>8</dt>
            <dd>diagram formats</dd>
          </div>
          <div>
            <dt>0</dt>
            <dd>telemetry, accounts or cloud lock-in</dd>
          </div>
        </dl>
      </div>
    </section>

    <section id="docs" class="fx-section">
      <div class="fx-section-head">
        <p class="fx-kicker">Documentation</p>
        <h2>Guides for writing, diagrams, documents and agents.</h2>
        <p>
          Set up the extension and learn the visual editor, diagrams, Office files, Git and agent
          tools.
        </p>
      </div>
      <div class="fx-docs-grid">
        <a v-for="d in docs" :key="d.title" class="fx-doc-card" :href="page(d.link)">
          <span class="fx-principle-icon" :class="`tone-${d.tone}`">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths[d.icon]" /></svg>
          </span>
          <b>{{ d.title }}</b>
          <span>{{ d.text }}</span>
          <i aria-hidden="true">↗</i>
        </a>
      </div>
      <p class="fx-docs-all">
        <a :href="page('/docs/')">Browse all documentation <span aria-hidden="true">→</span></a>
      </p>
    </section>

    <section class="fx-section fx-cta-wrap">
      <div class="fx-cta">
        <span class="fx-cta-icon">
          <img :src="page('/favicon.svg')" alt="" width="32" height="32" />
        </span>
        <h2>
          Install Flow in VS Code.<br />
          Free and open source.
        </h2>
        <div class="fx-cta-actions">
          <a class="fx-btn fx-btn-primary" href="#download">Install Flow</a>
          <a class="fx-btn fx-btn-cta-ghost" :href="page('/docs/')">Read the docs</a>
        </div>
        <p>
          Read the code on
          <a :href="LINKS.github" target="_blank" rel="noreferrer">GitHub</a>, try the
          <a :href="LINKS.tour" target="_blank" rel="noreferrer">feature tour</a> or report an issue
          in <a :href="LINKS.discussions" target="_blank" rel="noreferrer">Discussions</a>.
        </p>
      </div>
    </section>

    <footer class="fx-footer">
      <div class="fx-footer-card">
        <div class="fx-footer-brand">
          <img :src="page('/favicon.svg')" alt="" width="26" height="26" />
          <span>
            Flow is free and open source under
            <a :href="LINKS.license" target="_blank" rel="noreferrer">AGPL-3.0</a>. A
            community-maintained fork of Markdown For Humans.
          </span>
        </div>
        <nav aria-label="Footer">
          <a :href="LINKS.github" target="_blank" rel="noreferrer">GitHub</a>
          <a :href="page('/docs/')">Docs</a>
          <a :href="page('/releases/')">Releases</a>
          <a :href="page('/docs/reference/website-privacy')">Website privacy</a>
          <a :href="LINKS.tour" target="_blank" rel="noreferrer">Feature tour</a>
          <a :href="LINKS.license" target="_blank" rel="noreferrer">License</a>
          <a :href="LINKS.contributing" target="_blank" rel="noreferrer">Contributing</a>
          <a :href="LINKS.security" target="_blank" rel="noreferrer">Security</a>
        </nav>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.fx {
  --blue: #0a84ff;
  --blue-bright: #2997ff;
  --blue-deep: #0071e3;
  --cyan: #64d2ff;
  --blue-soft: rgba(10, 132, 255, 0.14);
  --blue-light: rgba(10, 132, 255, 0.24);
  --ink: #f5f5f7;
  --body: #d1d1d6;
  --muted: #a1a1a6;
  --line: rgba(255, 255, 255, 0.12);
  --line-strong: rgba(255, 255, 255, 0.2);
  --card: #111113;
  --card-2: #1c1c1e;
  --bg: #000000;
  --bg-soft: #0b0b0d;
  --green: #30d158;
  color: var(--body);
  overflow-x: clip;
}
:where(.fx) :where(h1, h2, h3, p, ol, ul, dl, dd) {
  margin: 0;
  padding: 0;
  border: 0;
}
:where(.fx) :where(a) {
  text-decoration: none;
}
.fx svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  flex: none;
}
.fx svg.fx-filled {
  fill: currentColor;
  stroke: none;
}

/* Hero */
.fx-hero {
  position: relative;
  overflow: hidden;
  padding: 88px 24px 210px;
  background:
    radial-gradient(900px 520px at 88% -10%, rgba(41, 151, 255, 0.32), transparent 62%),
    radial-gradient(760px 480px at 0% 100%, rgba(94, 92, 230, 0.28), transparent 65%),
    linear-gradient(160deg, #05070f 0%, #081227 48%, #05070f 100%);
  color: #f5f5f7;
}
.fx-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: radial-gradient(rgba(255, 255, 255, 0.12) 1px, transparent 1px);
  background-size: 24px 24px;
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.65), transparent 82%);
  pointer-events: none;
}
.fx-hero::after {
  content: '';
  position: absolute;
  inset: -12% -6%;
  background: linear-gradient(
    112deg,
    transparent 6%,
    rgba(110, 200, 235, 0.55) 26%,
    rgba(70, 145, 225, 0.48) 40%,
    transparent 56%,
    rgba(105, 102, 205, 0.52) 72%,
    rgba(70, 145, 225, 0.32) 85%,
    transparent 97%
  );
  filter: blur(48px) saturate(0.65);
  opacity: 0.06;
  mask-image: linear-gradient(180deg, #000 0%, #000 38%, transparent 76%);
  -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 38%, transparent 76%);
  pointer-events: none;
  will-change: transform;
  animation: fx-stripes-drift 42s ease-in-out infinite alternate;
}
@keyframes fx-stripes-drift {
  from {
    transform: translate3d(-10px, -5px, 0) rotate(-0.3deg);
  }
  to {
    transform: translate3d(10px, 5px, 0) rotate(0.3deg);
  }
}
.fx svg.fx-lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  stroke: none;
  filter: drop-shadow(0 0 6px rgba(80, 170, 255, 0.3));
  -webkit-mask-image: linear-gradient(
    102deg,
    transparent 26%,
    #000 52%,
    #000 84%,
    transparent 108%
  );
  mask-image: linear-gradient(102deg, transparent 26%, #000 52%, #000 84%, transparent 108%);
  animation: fx-lines-drift 38s ease-in-out infinite alternate;
  will-change: transform;
}
.fx-lines path {
  fill: none;
  stroke: url(#fxLineGrad);
  stroke-width: 1.3;
  stroke-linecap: round;
  opacity: var(--o, 0.22);
}
.fx-lines path.pulse {
  stroke: #cfeeff;
  stroke-width: 1.5;
  opacity: 0.34;
  stroke-dasharray: 140 1600;
  animation: fx-line-travel 34s linear infinite;
}
.fx-lines path.pulse.d1 {
  animation-delay: -9s;
  animation-duration: 38s;
}
.fx-lines path.pulse.d2 {
  animation-delay: -21s;
  animation-duration: 30s;
}
.fx-lines path.pulse.d3 {
  animation-delay: -15s;
  animation-duration: 42s;
}
@keyframes fx-lines-drift {
  from {
    transform: translate3d(-8px, -4px, 0);
  }
  to {
    transform: translate3d(8px, 5px, 0);
  }
}
@keyframes fx-line-travel {
  to {
    stroke-dashoffset: -1740;
  }
}
.fx-hero-in {
  position: relative;
  z-index: 1;
  max-width: 1180px;
  margin: 0 auto;
}
.fx-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 14px 5px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 13px;
  font-weight: 500;
  color: #f5f5f7;
  backdrop-filter: blur(12px);
  transition: background 0.2s, border-color 0.2s;
}
.fx-badge:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.24);
}
.fx-badge span:first-child {
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--blue);
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
.fx-hero h1 {
  margin-top: 22px;
  max-width: 900px;
  font-size: clamp(42px, 6vw, 76px);
  line-height: 1.02;
  font-weight: 700;
  letter-spacing: -0.045em;
  color: #f5f5f7;
  text-wrap: balance;
}
.fx-h1-line {
  display: block;
  animation: fx-rise 0.8s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.fx-h1-line + .fx-h1-line {
  animation-delay: 0.1s;
}
@keyframes fx-rise {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.fx-lede {
  margin-top: 20px;
  max-width: 680px;
  font-size: clamp(17px, 1.5vw, 20px);
  line-height: 1.6;
  color: rgba(245, 245, 247, 0.78);
  text-wrap: pretty;
}
.fx-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 28px;
}
.fx-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  border-radius: 14px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s, border-color 0.2s;
}
.fx-btn:hover {
  transform: translateY(-2px);
}
.fx-btn:focus-visible,
.fx-card-link:focus-visible,
.fx-doc-card:focus-visible,
.fx-dl-tabs button:focus-visible {
  outline: 2px solid var(--cyan);
  outline-offset: 3px;
  border-radius: 10px;
}
.fx-btn-primary {
  background: #f5f5f7;
  color: #000000;
}
.fx-btn-primary:hover {
  background: #ffffff;
}
.fx-btn-soft {
  background: rgba(255, 255, 255, 0.08);
  color: #f5f5f7;
  border: 1px solid rgba(255, 255, 255, 0.16);
  backdrop-filter: blur(12px);
}
.fx-btn-soft:hover {
  background: rgba(255, 255, 255, 0.14);
}
.fx-btn-ghost {
  padding-inline: 14px;
  color: #f5f5f7;
}
.fx-btn-ghost:hover {
  background: rgba(255, 255, 255, 0.1);
}
.fx-hero-note {
  margin-top: 18px;
  font-size: 14px;
  color: rgba(245, 245, 247, 0.56);
}

/* Hero screenshot overlapping the blue band */
.fx-hero-stage {
  position: relative;
  z-index: 2;
  max-width: 1180px;
  margin: -158px auto 0;
  padding: 0 24px;
}
.fx-window {
  overflow: hidden;
  border-radius: 20px;
  background: #0b0b0d;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow:
    0 40px 100px -24px rgba(0, 0, 0, 0.92),
    0 0 120px -48px rgba(10, 132, 255, 0.55),
    0 0 0 1px rgba(255, 255, 255, 0.04);
}
.fx-window-bar {
  position: relative;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 14px;
  background: #1c1c1e;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 12px;
  font-weight: 500;
  color: #a1a1a6;
}
.fx-dots {
  position: absolute;
  left: 14px;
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
  max-width: 75%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fx-window img {
  display: block;
  width: 100%;
  height: auto;
}

/* Facts */
.fx-facts-wrap {
  max-width: 1180px;
  margin: 0 auto;
  padding: 42px 24px 0;
}
.fx-facts {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
  padding: 22px 0 0;
  border-top: 1px solid var(--line);
}
.fx-facts li {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.fx-facts b {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}
.fx-facts span {
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--muted);
}

/* Sections */
.fx-section {
  max-width: 1180px;
  margin: 0 auto;
  padding: 96px 24px 0;
}
.fx-section-head {
  max-width: 720px;
  margin: 0 auto;
  text-align: center;
}
.fx-kicker {
  display: inline-block;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(10, 132, 255, 0.14);
  border: 1px solid rgba(10, 132, 255, 0.22);
  color: var(--cyan);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.fx-section-head h2,
.fx-tour h2,
.fx-open h2,
.fx-cta h2 {
  margin-top: 14px;
  font-size: clamp(30px, 4vw, 44px);
  line-height: 1.08;
  font-weight: 700;
  letter-spacing: -0.035em;
  color: var(--ink);
  text-wrap: balance;
}
.fx-section-head > p:last-child {
  margin-top: 14px;
  font-size: 17px;
  line-height: 1.6;
  color: var(--muted);
}
.fx-section-head .fx-kicker + h2 {
  margin-top: 14px;
}

/* Feature cards */
.fx-features {
  margin-top: 52px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
.fx-feature {
  display: flex;
  flex-direction: column;
  padding: 8px;
  border-radius: 28px;
  background: var(--card);
  border: 1px solid var(--line);
  box-shadow: 0 20px 50px -32px rgba(0, 0, 0, 0.9);
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s, box-shadow 0.2s;
}
.fx-feature:hover {
  transform: translateY(-4px);
  border-color: rgba(41, 151, 255, 0.45);
  box-shadow: 0 30px 60px -32px rgba(0, 0, 0, 0.95);
}
.fx-feature.is-wide {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
  gap: 8px;
  align-items: center;
}
.fx-feature.is-wide.is-flip .fx-media {
  order: 2;
}
.fx-media {
  overflow: hidden;
  border-radius: 21px;
  background: #000000;
  border: 1px solid rgba(255, 255, 255, 0.08);
  aspect-ratio: 16 / 10;
}
.fx-media img,
.fx-media video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top left;
}
.fx-media video {
  background: #000000;
}
.fx-media-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;
  height: 100%;
  background: rgba(255, 255, 255, 0.12);
}
.fx-media-pair img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
}
.fx-feature-copy {
  padding: 24px 24px 26px;
}
.fx-feature.is-wide .fx-feature-copy {
  padding: 34px 36px;
}
.fx-tag {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--cyan);
}
.fx-feature h3 {
  margin-top: 8px;
  font-size: 25px;
  line-height: 1.15;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--ink);
  text-wrap: balance;
}
.fx-feature.is-wide h3 {
  font-size: clamp(26px, 3vw, 34px);
}
.fx-feature p:not(.fx-tag) {
  margin-top: 10px;
  font-size: 15.5px;
  line-height: 1.62;
  color: var(--muted);
}
.fx-feature.is-wide p:not(.fx-tag) {
  font-size: 17px;
}
.fx-card-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 18px;
  font-size: 14.5px;
  font-weight: 500;
  color: var(--blue-bright);
}
.fx-card-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Feature tour */
.fx-tour {
  padding-top: 96px;
}
.fx-tour-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: 44px;
  align-items: center;
  padding: 48px;
  border-radius: 30px;
  background:
    radial-gradient(620px 300px at 100% 0%, rgba(10, 132, 255, 0.2), transparent 70%),
    #111113;
  border: 1px solid var(--line);
  box-shadow: 0 24px 60px -36px rgba(0, 0, 0, 0.9);
}
.fx-tour .fx-kicker {
  background: rgba(255, 255, 255, 0.06);
  border-color: var(--line);
}
.fx-tour h2 {
  font-size: clamp(28px, 3.4vw, 38px);
}
.fx-tour-copy > p:not(.fx-kicker) {
  margin-top: 14px;
  font-size: 16.5px;
  line-height: 1.65;
  color: var(--body);
}
.fx-tour-copy b {
  color: var(--ink);
}
.fx-tour-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 20px;
  margin-top: 24px;
}
.fx-btn-dark {
  background: var(--blue);
  color: #ffffff;
}
.fx-btn-dark:hover {
  background: var(--blue-bright);
}
.fx-inline-link {
  font-size: 14.5px;
  font-weight: 500;
  color: var(--blue-bright);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.fx-chapters {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.fx-chapters li {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 8px 22px -20px rgba(0, 0, 0, 0.9);
}
.fx-chapter-n {
  flex: none;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: rgba(10, 132, 255, 0.16);
  color: var(--cyan);
  font-size: 12.5px;
  font-weight: 700;
}
.fx-chapters b {
  display: block;
  font-size: 15px;
  color: var(--ink);
}
.fx-chapters span {
  display: block;
  margin-top: 2px;
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--muted);
}

/* Principles */
.fx-principles {
  margin-top: 48px;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.fx-principles li {
  padding: 26px;
  border-radius: 22px;
  border: 1px solid var(--line);
  background: var(--card);
  box-shadow: 0 14px 34px -26px rgba(0, 0, 0, 0.9);
  transition: border-color 0.2s;
}
.fx-principles li:hover {
  border-color: rgba(41, 151, 255, 0.35);
}
.fx-principle-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 13px;
}
.fx-principle-icon svg {
  width: 22px;
  height: 22px;
}
.tone-blue {
  background: rgba(10, 132, 255, 0.16);
  color: #64d2ff;
}
.tone-green {
  background: rgba(48, 209, 88, 0.16);
  color: #30d158;
}
.tone-orange {
  background: rgba(255, 159, 10, 0.16);
  color: #ff9f0a;
}
.tone-purple {
  background: rgba(191, 90, 242, 0.16);
  color: #bf5af2;
}
.tone-red {
  background: rgba(255, 69, 58, 0.16);
  color: #ff453a;
}
.fx-principles h3 {
  margin-top: 16px;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--ink);
}
.fx-principles p {
  margin-top: 7px;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--muted);
  text-wrap: pretty;
}

/* Download */
.fx-dl {
  margin-top: 48px;
  padding: 8px;
  border-radius: 30px;
  background: var(--card);
  border: 1px solid var(--line);
  box-shadow: 0 26px 60px -36px rgba(0, 0, 0, 0.95);
}
.fx-dl-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 22px;
  background: var(--bg-soft);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.fx-dl-tabs button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 8px 12px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.2s, color 0.2s, box-shadow 0.2s;
}
.fx-dl-tabs button:hover {
  color: var(--ink);
}
.fx-dl-tabs button.on {
  background: #2c2c2e;
  color: #ffffff;
  box-shadow: 0 6px 16px -10px rgba(0, 0, 0, 0.7);
}
.fx-dl-tabs svg {
  width: 17px;
  height: 17px;
}
.fx-dl-panel {
  padding: 28px 28px 26px;
}
.fx-dl-head {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: center;
  justify-content: space-between;
}
.fx-dl-title {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.fx-dl-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  flex: none;
  border-radius: 16px;
  background: rgba(10, 132, 255, 0.16);
  color: var(--cyan);
}
.fx-dl-icon svg {
  width: 25px;
  height: 25px;
}
.fx-dl-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.fx-dl-head h3 {
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--ink);
}
.fx-dl-title p {
  margin-top: 3px;
  font-size: 14px;
  color: var(--muted);
}
.fx-pill {
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(48, 209, 88, 0.16);
  color: var(--green);
  font-size: 11.5px;
  font-weight: 600;
}
.fx-btn-blue {
  background: var(--blue);
  color: #ffffff;
}
.fx-btn-blue:hover {
  background: var(--blue-bright);
}
.fx-btn-outline {
  background: rgba(255, 255, 255, 0.06);
  color: var(--ink);
  border: 1px solid var(--line-strong);
}
.fx-btn-outline:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(41, 151, 255, 0.5);
  color: #ffffff;
}
.fx-dl-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.fx-dl-detail {
  margin-top: 22px;
  padding: 18px 20px;
  border-radius: 20px;
  background: var(--bg-soft);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.fx-dl-detail :deep(.cc) {
  background: #161617;
}
.fx-dl-note {
  margin-top: 10px;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--muted);
}
.fx-dl-detail > .fx-dl-note:first-child {
  margin-top: 0;
}
.fx-dl-foot,
.fx-dl-routes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 22px;
  font-size: 13.5px;
  color: var(--muted);
}
.fx-dl-routes {
  margin-top: 14px;
  font-size: 13px;
}
.fx-dl-foot a,
.fx-dl-routes a {
  font-weight: 500;
  color: var(--blue-bright);
}
.fx-dl-foot a:hover,
.fx-dl-routes a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Open source */
.fx-open-card {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 40px;
  align-items: center;
  padding: 48px;
  border-radius: 30px;
  border: 1px solid var(--line);
  background: var(--card);
  box-shadow: 0 24px 60px -36px rgba(0, 0, 0, 0.9);
}
.fx-open h2 {
  font-size: clamp(28px, 3.4vw, 38px);
}
.fx-open-copy > p:not(.fx-kicker) {
  margin-top: 14px;
  font-size: 16px;
  line-height: 1.68;
  color: var(--body);
}
.fx-open-copy b {
  color: var(--ink);
}
.fx-open-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 24px;
}
.fx-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.fx-stats > div {
  padding: 20px;
  border-radius: 18px;
  background: rgba(10, 132, 255, 0.1);
  border: 1px solid rgba(10, 132, 255, 0.2);
}
.fx-stats dt {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--cyan);
}
.fx-stats dd {
  margin-top: 4px;
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--muted);
}

/* Docs cards */
.fx-docs-grid {
  margin-top: 48px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.fx-doc-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 24px;
  border-radius: 22px;
  border: 1px solid var(--line);
  background: var(--card);
  box-shadow: 0 14px 34px -26px rgba(0, 0, 0, 0.9);
  transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s, box-shadow 0.2s;
}
.fx-doc-card:hover {
  transform: translateY(-4px);
  border-color: rgba(41, 151, 255, 0.45);
  box-shadow: 0 26px 52px -28px rgba(0, 0, 0, 0.95);
}
.fx-doc-card b {
  margin-top: 16px;
  font-size: 17px;
  font-weight: 600;
  color: var(--ink);
}
.fx-doc-card > span:not(.fx-principle-icon) {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.55;
  color: var(--muted);
}
.fx-doc-card i {
  position: absolute;
  top: 22px;
  right: 22px;
  font-style: normal;
  font-size: 16px;
  font-weight: 700;
  color: var(--blue-bright);
}
.fx-docs-all {
  margin-top: 26px;
  text-align: center;
  font-size: 15px;
  font-weight: 500;
}
.fx-docs-all a {
  color: var(--blue-bright);
}
.fx-docs-all a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* CTA */
.fx-cta-wrap {
  padding-top: 104px;
}
.fx-cta {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 64px 28px;
  border-radius: 32px;
  text-align: center;
  color: #ffffff;
  background:
    radial-gradient(620px 320px at 88% 0%, rgba(41, 151, 255, 0.34), transparent 65%),
    radial-gradient(520px 280px at 0% 100%, rgba(94, 92, 230, 0.28), transparent 65%),
    linear-gradient(150deg, #0a1a3a 0%, #061024 55%, #050b18 100%);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow:
    0 34px 80px -34px rgba(0, 0, 0, 0.95),
    0 0 90px -48px rgba(10, 132, 255, 0.6);
}
.fx-cta-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 16px;
  background: #f5f5f7;
}
.fx-cta h2 {
  margin-top: 22px;
  max-width: 720px;
  color: #ffffff;
}
.fx-cta-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 28px;
}
.fx-btn-cta-ghost {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.fx-btn-cta-ghost:hover {
  background: rgba(255, 255, 255, 0.14);
}
.fx-cta p {
  margin-top: 24px;
  max-width: 640px;
  font-size: 14px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.72);
}
.fx-cta p a {
  color: #ffffff;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Footer */
.fx-footer {
  max-width: 1180px;
  margin: 0 auto;
  padding: 64px 24px 48px;
}
.fx-footer-card {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: center;
  justify-content: space-between;
  padding: 22px 24px;
  border-radius: 22px;
  border: 1px solid var(--line);
  background: var(--card);
  font-size: 13.5px;
  color: var(--muted);
}
.fx-footer-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 540px;
}
.fx-footer-brand a {
  color: var(--ink);
  font-weight: 700;
}
.fx-footer-brand a:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.fx-footer nav {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
.fx-footer nav a {
  font-weight: 500;
  color: var(--body);
}
.fx-footer nav a:hover {
  color: var(--blue-bright);
}

@media (prefers-reduced-motion: reduce) {
  .fx-h1-line,
  .fx-btn,
  .fx-feature,
  .fx-doc-card,
  .fx-hero::after,
  .fx svg.fx-lines,
  .fx-lines path,
  .fx-lines path.pulse {
    animation: none;
    transition: none;
  }
  .fx-btn:hover,
  .fx-feature:hover,
  .fx-doc-card:hover {
    transform: none;
  }
}

@media (max-width: 1020px) {
  .fx-tour-card,
  .fx-open-card {
    grid-template-columns: minmax(0, 1fr);
    padding: 36px 28px;
  }
  .fx-principles,
  .fx-docs-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .fx-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 820px) {
  .fx-feature.is-wide {
    grid-template-columns: minmax(0, 1fr);
  }
  .fx-feature.is-wide.is-flip .fx-media {
    order: 0;
  }
  .fx-feature.is-wide .fx-feature-copy {
    padding: 22px 20px 24px;
  }
  .fx-dl-tabs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .fx-hero {
    padding: 64px 20px 150px;
  }
  .fx-hero::after {
    opacity: 0.04;
  }
  .fx-lines {
    opacity: 0.62;
  }
  .fx-lines path {
    stroke-width: 1;
  }
  .fx-lines .line-extra {
    display: none;
  }
  .fx-hero-stage {
    margin-top: -112px;
    padding: 0 14px;
  }
  .fx-window-bar {
    height: 28px;
  }
  .fx-section {
    padding: 72px 20px 0;
  }
  .fx-facts-wrap {
    padding: 32px 20px 0;
  }
  .fx-features,
  .fx-principles,
  .fx-docs-grid,
  .fx-facts,
  .fx-stats {
    grid-template-columns: minmax(0, 1fr);
  }
  .fx-feature-copy {
    padding: 20px 18px 22px;
  }
  .fx-tour-card,
  .fx-open-card {
    padding: 26px 20px;
  }
  .fx-dl-panel {
    padding: 20px 14px 18px;
  }
  .fx-dl-tabs {
    grid-template-columns: minmax(0, 1fr);
  }
  .fx-cta {
    padding: 44px 20px;
  }
  .fx-footer {
    padding: 48px 20px 36px;
  }
}
</style>
