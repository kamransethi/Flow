<script setup lang="ts">
import { withBase } from 'vitepress'

const categories = [
  {
    title: 'Start here',
    text: 'What Flux is, how to install it and updates, and what happens on your first Markdown file.',
    link: '/docs/start/what-is-flux',
  },
  {
    title: 'Writing',
    text: 'The toolbar and slash menu, tables, images, links, wikilinks, frontmatter and save fidelity.',
    link: '/docs/writing/editor',
  },
  {
    title: 'Diagrams & visuals',
    text: 'Mermaid, BPMN, OpenFlowKit, Excalidraw drawings, Draw.io files and spreadsheets.',
    link: '/docs/diagrams/diagrams',
  },
  {
    title: 'AI & agents',
    text: 'Connections and local models, AI writing actions, reviewing agent changes and skills.',
    link: '/docs/ai/connections',
  },
  {
    title: 'Views & knowledge',
    text: 'The sidebar and Properties panel, presentation mode, HTML outline, the graph and link health.',
    link: '/docs/views/views',
  },
  {
    title: 'Integrations & reference',
    text: 'Git and GitHub sync, import and export, Language Model tools, the headless CLI, settings, plugins and privacy.',
    link: '/docs/integrations/git-and-export',
  },
]
</script>

<template>
  <div class="dh">
    <div class="dh-kicker">Documentation</div>
    <h1>Learn Flux, <em>one Markdown file at a time.</em></h1>
    <p class="dh-lede">
      Install the app, write with the visual editor, then connect the knowledge graph, your agent
      and your repository.
    </p>
    <div class="dh-grid">
      <a v-for="c in categories" :key="c.title" class="dh-card" :href="withBase(c.link)">
        <b>{{ c.title }}</b>
        <span>{{ c.text }}</span>
      </a>
    </div>
  </div>
</template>

<style scoped>
.dh {
  padding-top: 8px;
}
.dh-kicker {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #2997ff;
}
.dh h1 {
  margin-top: 10px;
  font-size: 42px;
  line-height: 1.1;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: #f5f5f7;
}
.dh h1 em {
  font-style: normal;
  color: #2997ff;
}
.dh-lede {
  margin-top: 14px;
  max-width: 620px;
  font-size: 17px;
  line-height: 1.6;
  color: #a1a1a6;
}
.dh-grid {
  margin-top: 36px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.dh-card {
  display: block;
  text-decoration: none;
  padding: 22px 24px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #1d1d1f;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.dh-card:hover {
  border-color: rgba(41, 151, 255, 0.55);
  box-shadow: 0 16px 34px -22px rgba(0, 0, 0, 0.9);
}
.dh-card b {
  display: block;
  font-size: 17px;
  color: #f5f5f7;
}
.dh-card span {
  display: block;
  margin-top: 6px;
  font-size: 14.5px;
  line-height: 1.55;
  color: #a1a1a6;
}
@media (max-width: 720px) {
  .dh h1 {
    font-size: 32px;
  }
  .dh-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
