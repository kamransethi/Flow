import { defineConfig } from 'vitepress'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Static files the extension downloads at run time, published at <base>/flow-assets/.
// Copied after the build rather than kept in public/ so the docs dev server doesn't
// serve 20+ MB of binaries.
const ASSETS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../flow-assets')

const BASE = '/Flow/'

const SITE_URL = 'https://kamransethi.github.io/Flow/'
const SITE_DESCRIPTION =
  'Flow is a visual WYSIWYG Markdown editor for VS Code with live tables, Mermaid, D2, Graphviz, BPMN and DMN diagrams, Word/PDF viewers, spreadsheets, a local knowledge graph and optional AI agent tools.'
const SITE_IMAGE =
  'https://raw.githubusercontent.com/kamransethi/Flow/develop/media/readme/hero.png'

export default defineConfig({
  title: 'Flow',
  titleTemplate: ':title | Flow',
  description: SITE_DESCRIPTION,
  lastUpdated: true,
  appearance: 'force-dark',
  base: BASE,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#000000' }],
    ['meta', { name: 'description', content: SITE_DESCRIPTION }],
    [
      'meta',
      {
        name: 'keywords',
        content:
          'Markdown editor, VS Code extension, WYSIWYG Markdown, Mermaid diagrams, D2, Graphviz, BPMN, DMN, knowledge graph, Markdown to PDF, Markdown to Word, AI agents',
      },
    ],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Flow' }],
    ['meta', { property: 'og:title', content: 'Flow — Visual Markdown Editor for VS Code' }],
    ['meta', { property: 'og:description', content: SITE_DESCRIPTION }],
    ['meta', { property: 'og:url', content: SITE_URL }],
    ['meta', { property: 'og:image', content: SITE_IMAGE }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: 'Flow — Visual Markdown Editor for VS Code' }],
    ['meta', { name: 'twitter:description', content: SITE_DESCRIPTION }],
    ['meta', { name: 'twitter:image', content: SITE_IMAGE }],
  ],
  transformHead({ pageData }) {
    const title = pageData.title
      ? `${pageData.title} | Flow`
      : 'Flow — Visual Markdown Editor for VS Code'
    const description =
      (pageData.frontmatter.description as string | undefined) ?? SITE_DESCRIPTION
    const url = `${SITE_URL}${pageData.relativePath
      .replace(/(^|\/)index\.md$/, '$1')
      .replace(/\.md$/, '')}`
    return [
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['link', { rel: 'canonical', href: url }],
    ]
  },
  buildEnd(siteConfig) {
    fs.cpSync(ASSETS_DIR, path.join(siteConfig.outDir, 'flow-assets'), { recursive: true })
  },
  // The Releases page links to /downloads/<name>.vsix, a runtime asset copied in by CI
  // (see .github/workflows/release-docs.yml) rather than a doc page.
  ignoreDeadLinks: [/^\/downloads\//],
  rewrites: {
    '01.start/01.what-is-flux.md': 'docs/start/what-is-flux.md',
    '01.start/02.install.md': 'docs/start/install.md',
    '01.start/03.first-run.md': 'docs/start/first-run.md',
    '02.writing/01.editor.md': 'docs/writing/editor.md',
    '02.writing/02.tables-and-images.md': 'docs/writing/tables-and-images.md',
    '02.writing/03.links-and-properties.md': 'docs/writing/links-and-properties.md',
    '03.diagrams/01.diagrams.md': 'docs/diagrams/diagrams.md',
    '03.diagrams/02.spreadsheets.md': 'docs/diagrams/spreadsheets.md',
    '04.ai/01.connections.md': 'docs/ai/connections.md',
    '04.ai/02.writing-actions.md': 'docs/ai/writing-actions.md',
    '04.ai/03.review-changes.md': 'docs/ai/review-changes.md',
    '04.ai/04.skills.md': 'docs/ai/skills.md',
    '05.views/01.views.md': 'docs/views/views.md',
    '06.knowledge/01.graph-and-links.md': 'docs/knowledge/graph-and-links.md',
    '07.integrations/01.git-and-export.md': 'docs/integrations/git-and-export.md',
    '07.integrations/02.lm-tools.md': 'docs/integrations/lm-tools.md',
    '07.integrations/03.cli.md': 'docs/integrations/cli.md',
    '08.reference/01.settings.md': 'docs/reference/settings.md',
    '08.reference/02.privacy-and-security.md': 'docs/reference/privacy-and-security.md',
    '08.reference/03.keyboard-shortcuts.md': 'docs/reference/keyboard-shortcuts.md',
    '10.releases/:page': 'releases/:page',
  },
  themeConfig: {
    nav: [
      { text: 'Features', link: '/#features' },
      { text: 'Docs', link: '/docs/' },
      { text: 'Releases', link: '/releases/' },
      { text: 'Install', link: '/docs/start/install' },
    ],
    sidebar: [
      {
        text: 'Start here',
        items: [
          { text: 'What is Flux', link: '/docs/start/what-is-flux' },
          { text: 'Install & updates', link: '/docs/start/install' },
          { text: 'First run', link: '/docs/start/first-run' },
        ],
      },
      {
        text: 'Writing',
        items: [
          { text: 'Editor & toolbar', link: '/docs/writing/editor' },
          { text: 'Tables & images', link: '/docs/writing/tables-and-images' },
          { text: 'Links & properties', link: '/docs/writing/links-and-properties' },
        ],
      },
      {
        text: 'Diagrams & visuals',
        items: [
          { text: 'Diagrams & drawings', link: '/docs/diagrams/diagrams' },
          { text: 'Spreadsheets', link: '/docs/diagrams/spreadsheets' },
        ],
      },
      {
        text: 'AI & agents',
        items: [
          { text: 'AI connections', link: '/docs/ai/connections' },
          { text: 'AI writing actions', link: '/docs/ai/writing-actions' },
          { text: 'Review agent changes', link: '/docs/ai/review-changes' },
          { text: 'Skills', link: '/docs/ai/skills' },
        ],
      },
      {
        text: 'Views & knowledge',
        items: [
          { text: 'Views & presentation', link: '/docs/views/views' },
          { text: 'Graph & link health', link: '/docs/knowledge/graph-and-links' },
        ],
      },
      {
        text: 'Integrations & reference',
        items: [
          { text: 'Git, export & import', link: '/docs/integrations/git-and-export' },
          { text: 'Language Model tools', link: '/docs/integrations/lm-tools' },
          { text: 'Headless CLI', link: '/docs/integrations/cli' },
          { text: 'Settings & plugins', link: '/docs/reference/settings' },
          { text: 'Keyboard shortcuts', link: '/docs/reference/keyboard-shortcuts' },
          { text: 'Privacy & security', link: '/docs/reference/privacy-and-security' },
          { text: 'Releases', link: '/releases/' },
        ],
      },
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/kamransethi/Flow' },
    ],
    search: { provider: 'local' },
    outline: { level: [2, 3], label: 'On this page' },
    lastUpdated: { text: 'Updated' },
    footer: { message: 'Flux is an open-source Markdown workspace for VS Code.' },
  },
})
