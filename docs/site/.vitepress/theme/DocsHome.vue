<script setup lang="ts">
import { withBase } from 'vitepress'

const categories = [
  {
    title: 'Get started',
    text: 'Install Flow, open your first Markdown file and check your setup.',
    link: '/docs/start/get-started',
  },
  {
    title: 'Writing',
    text: 'The toolbar and slash menu, tables, images, links, front matter and paste.',
    link: '/docs/writing/writing',
  },
  {
    title: 'Diagrams & files',
    text: 'Mermaid, BPMN, OpenFlowKit, drawings, spreadsheets, Word, PDF and HTML.',
    link: '/docs/diagrams/diagrams',
  },
  {
    title: 'AI & agents',
    text: 'Optional AI connections, writing actions, reviewing agent changes, skills, agent tools and the CLI.',
    link: '/docs/ai/ai',
  },
  {
    title: 'Knowledge & views',
    text: 'The knowledge graph, link health, search, presentation mode and themes.',
    link: '/docs/knowledge/knowledge-and-views',
  },
  {
    title: 'Git, export & reference',
    text: 'Save to Git, export to Word and PDF, settings, privacy and keyboard shortcuts.',
    link: '/docs/integrations/git-and-export',
  },
]</script>

<template>
  <div class="dh">
    <div class="dh-kicker">Documentation</div>
    <h1>Learn Flow, <em>one Markdown file at a time.</em></h1>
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
