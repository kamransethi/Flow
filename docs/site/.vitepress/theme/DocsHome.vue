<script setup lang="ts">
import { withBase } from 'vitepress'

const page = (path: string): string => withBase(path)

const iconPaths: Record<string, string> = {
  book: 'M4 5a2 2 0 0 1 2-2h6v18H6a2 2 0 0 1-2-2V5Zm8-2h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6',
  document: 'M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 8h6M9 15h6',
  diagram: 'M5 4h5v5H5zM14 4h5v5h-5zM9 15h6v5H9zM7.5 9v2.5h9V9M12 11.5V15',
  sparkle:
    'M12 3l1.8 4.8L18.5 9.5l-4.7 1.7L12 16l-1.8-4.8L5.5 9.5l4.7-1.7L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z',
  graph: 'M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm12 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM10.5 9.5 7.8 13m5.7-3.5L15 13',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
}

const categories = [
  {
    title: 'Start here',
    text: 'Install Flow, open your first Markdown file, check your setup and try the feature tour.',
    link: '/docs/start/get-started',
    icon: 'book',
    tone: 'blue',
  },
  {
    title: 'Writing',
    text: 'The visual editor, toolbar, slash menu, tables, images, links, properties and save fidelity.',
    link: '/docs/writing/writing',
    icon: 'document',
    tone: 'green',
  },
  {
    title: 'Diagrams & documents',
    text: 'Mermaid, BPMN, DMN, Excalidraw, OpenFlowKit, D2, Graphviz, Office files, spreadsheets, forms and HTML outlines.',
    link: '/docs/diagrams/diagrams',
    icon: 'diagram',
    tone: 'orange',
  },
  {
    title: 'AI & agents',
    text: 'Optional AI connections, writing actions, reviewing agent changes, skills, flow_* tools and the headless CLI.',
    link: '/docs/ai/ai',
    icon: 'sparkle',
    tone: 'purple',
  },
  {
    title: 'Knowledge & views',
    text: 'The 2D and 3D knowledge graph, Link Guardian, search, presentation mode, themes and Flow Home.',
    link: '/docs/knowledge/knowledge-and-views',
    icon: 'graph',
    tone: 'blue',
  },
  {
    title: 'Integrations & reference',
    text: 'Save to Git, import and export, settings, privacy, supported formats and keyboard shortcuts.',
    link: '/docs/reference/settings-and-privacy',
    icon: 'folder',
    tone: 'red',
  },
]
</script>

<template>
  <div class="dh">
    <section class="dh-hero">
      <div class="dh-hero-in">
        <p class="dh-badge">Documentation</p>
        <h1>Flow Markdown editor documentation</h1>
        <p class="dh-lede">
          Install the extension, learn the visual editor, diagrams, Office files and agent tools, and
          check the settings and shortcuts reference.
        </p>
        <div class="dh-actions">
          <a class="dh-btn dh-btn-primary" :href="page('/docs/start/get-started')">
            Install Flow
          </a>
          <a class="dh-btn dh-btn-soft" :href="page('/docs/start/feature-tour')">
            Feature tour
          </a>
          <a class="dh-btn dh-btn-soft" :href="page('/docs/ai/cli')">
            Flow CLI guide
          </a>
        </div>
      </div>
    </section>
    <section class="dh-cards">
      <div class="dh-grid">
        <a v-for="c in categories" :key="c.title" class="dh-card" :href="page(c.link)">
          <span class="dh-icon" :class="`tone-${c.tone}`">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="iconPaths[c.icon]" /></svg>
          </span>
          <b>{{ c.title }}</b>
          <span>{{ c.text }}</span>
          <i aria-hidden="true">↗</i>
        </a>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dh {
  width: 100vw;
  margin-left: calc(50% - 50vw);
  margin-right: calc(50% - 50vw);
  margin-top: -40px;
  overflow-x: clip;
}
.dh svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dh-hero {
  padding: 84px 24px 142px;
  background:
    radial-gradient(820px 440px at 88% 0%, rgba(41, 151, 255, 0.28), transparent 62%),
    radial-gradient(680px 400px at 0% 100%, rgba(94, 92, 230, 0.24), transparent 65%),
    linear-gradient(160deg, #05070f 0%, #081227 50%, #05070f 100%);
  color: #f5f5f7;
}
.dh-hero-in {
  max-width: 960px;
  margin: 0 auto;
}
.dh-badge {
  display: inline-block;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.16);
  font-size: 12.5px;
  font-weight: 600;
  color: #f5f5f7;
}
.dh h1 {
  margin-top: 16px;
  font-size: clamp(36px, 5vw, 58px);
  line-height: 1.04;
  font-weight: 700;
  letter-spacing: -0.04em;
  color: #f5f5f7;
}
.dh-lede {
  margin-top: 18px;
  max-width: 620px;
  font-size: 18px;
  line-height: 1.6;
  color: rgba(245, 245, 247, 0.78);
}
.dh-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 26px;
}
.dh-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 11px 18px;
  border-radius: 13px;
  font-size: 15px;
  font-weight: 700;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s;
}
.dh-btn:hover {
  transform: translateY(-2px);
}
.dh-btn:focus-visible,
.dh-card:focus-visible {
  outline: 2px solid #64d2ff;
  outline-offset: 3px;
  border-radius: 12px;
}
.dh-btn-primary {
  background: #f5f5f7;
  color: #000000;
}
.dh-btn-primary:hover {
  background: #ffffff;
}
.dh-btn-soft {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #f5f5f7;
}
.dh-btn-soft:hover {
  background: rgba(255, 255, 255, 0.14);
}
.dh-cards {
  max-width: 1080px;
  margin: -76px auto 0;
  padding: 0 24px 24px;
  position: relative;
}
.dh-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.dh-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 26px 24px;
  border-radius: 22px;
  background: #111113;
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 20px 44px -28px rgba(0, 0, 0, 0.9);
  text-decoration: none !important;
  transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s, box-shadow 0.2s;
}
.dh-card b,
.dh-card > span {
  text-decoration: none !important;
}
.dh-card:hover {
  transform: translateY(-4px);
  border-color: rgba(41, 151, 255, 0.45);
  box-shadow: 0 26px 52px -28px rgba(0, 0, 0, 0.95);
}
.dh-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 13px;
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
.dh-card b {
  margin-top: 16px;
  font-size: 17px;
  font-weight: 700;
  color: #f5f5f7;
}
.dh-card > span:not(.dh-icon) {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.55;
  color: #a1a1a6;
}
.dh-card i {
  position: absolute;
  top: 24px;
  right: 24px;
  font-style: normal;
  font-weight: 700;
  color: #2997ff;
}
@media (prefers-reduced-motion: reduce) {
  .dh-btn,
  .dh-card {
    transition: none;
  }
  .dh-btn:hover,
  .dh-card:hover {
    transform: none;
  }
}
@media (max-width: 900px) {
  .dh-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .dh-hero {
    padding: 56px 20px 120px;
  }
  .dh-cards {
    padding: 0 16px 16px;
  }
  .dh-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
