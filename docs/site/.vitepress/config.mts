import type { HeadConfig } from 'vitepress'
import type { ConfigEnv } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Static files the extension downloads at run time, published at <base>/flow-assets/.
// Copied after the build rather than kept in public/ so the docs dev server doesn't
// serve 20+ MB of binaries.
const ASSETS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../flow-assets')

const BASE = '/Flow/'

const SITE_URL = 'https://kamransethi.github.io/Flow/'
const SITE_TITLE = 'Flow: Visual Markdown Editor for VS Code'
const SITE_DESCRIPTION =
  'Flow is a free, open-source visual Markdown editor for VS Code with tables, diagrams, Office viewers, forms and a local knowledge graph.'
const SITE_IMAGE = `${SITE_URL}og-image.png`
const SITE_IMAGE_ALT = 'Flow: visual Markdown editor for VS Code'

// Search Console URL-prefix property https://kamransethi.github.io/Flow/.
// GoatCounter site code for the owner's flowdocs dashboard; an empty value
// keeps the count script out of production builds.
const GOOGLE_SITE_VERIFICATION = '5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4'
const GOATCOUNTER_CODE = 'flowdocs'

const SOFTWARE_APPLICATION_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Flow Studio',
  alternateName: 'Flow',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'macOS, Windows, Linux',
  url: SITE_URL,
  downloadUrl: 'https://github.com/kamransethi/Flow/releases/latest',
  license: 'https://github.com/kamransethi/Flow/blob/develop/LICENSE.md',
  softwareRequirements: 'VS Code 1.95 or later',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  sameAs: [
    'https://github.com/kamransethi/Flow',
    'https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor',
    'https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor',
  ],
}

export default ({ command }: ConfigEnv) => {
  // Production-only: dev and preview never emit verification or analytics tags.
  const analyticsHead: HeadConfig[] = []
  if (command === 'build') {
    if (GOOGLE_SITE_VERIFICATION) {
      analyticsHead.push([
        'meta',
        { name: 'google-site-verification', content: GOOGLE_SITE_VERIFICATION },
      ])
    }
    if (GOATCOUNTER_CODE) {
      analyticsHead.push([
        'script',
        {
          async: true,
          'data-goatcounter': `https://${GOATCOUNTER_CODE}.goatcounter.com/count`,
          src: 'https://gc.zgo.at/count.js',
        },
      ])
    }
  }

  return {
    title: 'Flow',
    titleTemplate: ':title | Flow',
    description: SITE_DESCRIPTION,
    lastUpdated: true,
    appearance: false,
    base: BASE,
    cleanUrls: true,
    sitemap: { hostname: SITE_URL },
    head: [
      ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}favicon.svg` }],
      ['meta', { name: 'theme-color', content: '#161617' }],
      ['meta', { name: 'color-scheme', content: 'dark' }],
      ['meta', { name: 'description', content: SITE_DESCRIPTION }],
      [
        'meta',
        {
          name: 'keywords',
          content:
            'Markdown editor, VS Code extension, WYSIWYG Markdown, open source Markdown editor, Mermaid diagrams, BPMN, DMN, Excalidraw, OpenFlowKit, D2, Graphviz, knowledge graph, Markdown to PDF, Markdown to Word, forms, HTML outline, AI agents',
        },
      ],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:site_name', content: 'Flow' }],
      ['meta', { property: 'og:title', content: SITE_TITLE }],
      ['meta', { property: 'og:description', content: SITE_DESCRIPTION }],
      ['meta', { property: 'og:url', content: SITE_URL }],
      ['meta', { property: 'og:image', content: SITE_IMAGE }],
      ['meta', { property: 'og:image:type', content: 'image/png' }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { property: 'og:image:alt', content: SITE_IMAGE_ALT }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: SITE_TITLE }],
      ['meta', { name: 'twitter:description', content: SITE_DESCRIPTION }],
      ['meta', { name: 'twitter:image', content: SITE_IMAGE }],
      ['meta', { name: 'twitter:image:alt', content: SITE_IMAGE_ALT }],
      ...analyticsHead,
    ],
    transformHtml(code) {
      return code.replace(/<html([^>]*)>/, '<html$1 class="dark">')
    },
    transformHead({ pageData, title }) {
      const description =
        (pageData.frontmatter.description as string | undefined) ?? SITE_DESCRIPTION
      const relative = pageData.relativePath
        .replace(/(^|\/)index\.md$/, '$1')
        .replace(/\.md$/, '')
      const url = `${SITE_URL}${relative}`
      const head: HeadConfig[] = [
        ['meta', { name: 'description', content: description }],
        ['meta', { property: 'og:title', content: title }],
        ['meta', { property: 'og:description', content: description }],
        ['meta', { property: 'og:url', content: url }],
        ['meta', { name: 'twitter:title', content: title }],
        ['meta', { name: 'twitter:description', content: description }],
        ['link', { rel: 'canonical', href: url }],
      ]
      if (pageData.relativePath === 'index.md') {
        head.push([
          'script',
          { type: 'application/ld+json' },
          JSON.stringify(SOFTWARE_APPLICATION_LD),
        ])
      } else if (
        pageData.relativePath.startsWith('docs/') &&
        pageData.relativePath !== 'docs/index.md'
      ) {
        const pageTitle = pageData.title || title
        const breadcrumb = {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Flow', item: SITE_URL },
            { '@type': 'ListItem', position: 2, name: 'Documentation', item: `${SITE_URL}docs/` },
            { '@type': 'ListItem', position: 3, name: pageTitle, item: url },
          ],
        }
        const article = {
          '@context': 'https://schema.org',
          '@type': 'TechArticle',
          headline: pageTitle,
          description,
          url,
          mainEntityOfPage: url,
          inLanguage: 'en',
          isPartOf: { '@type': 'WebSite', name: 'Flow', url: SITE_URL },
        }
        head.push([
          'script',
          { type: 'application/ld+json' },
          JSON.stringify({ '@context': 'https://schema.org', '@graph': [breadcrumb, article] }),
        ])
      }
      return head
    },
    buildEnd(siteConfig) {
      fs.cpSync(ASSETS_DIR, path.join(siteConfig.outDir, 'flow-assets'), { recursive: true })
    },
    // The Releases page links to /downloads/<name>.vsix, a runtime asset copied in by CI
    // (see .github/workflows/release-docs.yml) rather than a doc page.
    ignoreDeadLinks: [/^\/downloads\//],
    rewrites: {
      '01.start/01.get-started.md': 'docs/start/get-started.md',
      '01.start/02.feature-tour.md': 'docs/start/feature-tour.md',
      '02.writing/01.writing.md': 'docs/writing/writing.md',
      '03.diagrams/01.diagrams.md': 'docs/diagrams/diagrams.md',
      '03.diagrams/02.office-files.md': 'docs/documents/office-files.md',
      '03.diagrams/03.forms-and-outlines.md': 'docs/documents/forms-and-outlines.md',
      '04.ai/01.ai.md': 'docs/ai/ai.md',
      '04.ai/02.agent-tools-and-cli.md': 'docs/ai/agent-tools-and-cli.md',
      '04.ai/03.cli.md': 'docs/ai/cli.md',
      '04.ai/04.diagram-tools.md': 'docs/ai/diagram-tools.md',
      '05.knowledge/01.knowledge-and-views.md': 'docs/knowledge/knowledge-and-views.md',
      '06.integrations/01.git-and-export.md': 'docs/integrations/git-and-export.md',
      '07.reference/01.settings-and-privacy.md': 'docs/reference/settings-and-privacy.md',
      '07.reference/02.keyboard-shortcuts.md': 'docs/reference/keyboard-shortcuts.md',
      '07.reference/03.website-privacy.md': 'docs/reference/website-privacy.md',
      '08.guides/01.obsidian-alternative-vs-code.md': 'docs/guides/obsidian-alternative-vs-code.md',
      '10.releases/:page': 'releases/:page',
    },
    themeConfig: {
      logo: '/favicon.svg',
      siteTitle: 'Flow',
      nav: [
        { text: 'Features', link: '/#features' },
        { text: 'Docs', link: '/docs/' },
        { text: 'CLI', link: '/docs/ai/cli' },
        { text: 'Releases', link: '/releases/' },
        { text: 'Install', link: '/#download' },
      ],
      sidebar: {
        '/docs/': [
          {
            text: 'Start',
            items: [
              { text: 'Get started', link: '/docs/start/get-started' },
              { text: 'Feature tour', link: '/docs/start/feature-tour' },
            ],
          },
          {
            text: 'Write',
            items: [{ text: 'Writing', link: '/docs/writing/writing' }],
          },
          {
            text: 'Diagrams & documents',
            items: [
              { text: 'Diagrams', link: '/docs/diagrams/diagrams' },
              { text: 'Office files & spreadsheets', link: '/docs/documents/office-files' },
              { text: 'Forms & HTML outlines', link: '/docs/documents/forms-and-outlines' },
            ],
          },
          {
            text: 'AI & agents',
            items: [
              { text: 'AI', link: '/docs/ai/ai' },
              { text: 'Agent tools', link: '/docs/ai/agent-tools-and-cli' },
              { text: 'CLI & MCP', link: '/docs/ai/cli' },
              { text: 'Diagram tools', link: '/docs/ai/diagram-tools' },
            ],
          },
          {
            text: 'Knowledge',
            items: [
              { text: 'Knowledge & views', link: '/docs/knowledge/knowledge-and-views' },
              { text: 'Git, import & export', link: '/docs/integrations/git-and-export' },
            ],
          },
          {
            text: 'Guides',
            items: [
              { text: 'Obsidian alternative', link: '/docs/guides/obsidian-alternative-vs-code' },
            ],
          },
          {
            text: 'Reference',
            items: [
              { text: 'Settings & privacy', link: '/docs/reference/settings-and-privacy' },
              { text: 'Keyboard shortcuts', link: '/docs/reference/keyboard-shortcuts' },
              { text: 'Website privacy', link: '/docs/reference/website-privacy' },
              { text: 'Releases', link: '/releases/' },
            ],
          },
        ],
      },
      socialLinks: [
        { icon: 'github', link: 'https://github.com/kamransethi/Flow' },
      ],
      search: { provider: 'local' },
      outline: { level: [2, 3], label: 'On this page' },
      lastUpdated: { text: 'Updated' },
      footer: {
        message: `Flow is licensed under AGPL-3.0. A community-maintained fork of Markdown For Humans. <a href="${BASE}docs/reference/website-privacy">Website privacy</a>`,
        copyright: 'Open source on GitHub',
      },
    },
  }
}
