<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import CopyCommand from './CopyCommand.vue'

type Os = 'macos' | 'windows' | 'linux'

type Tool = {
  name: string
  used: string
  install: string
  verify: string
  scope?: string
  scopeNote?: string
  distro?: string[]
}

const STORAGE_KEY = 'flow.diagramTools.os'

const tabs: { id: Os; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
]

const oneLiners: Record<Os, string> = {
  macos: 'curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash',
  windows: 'irm https://kamransethi.github.io/Flow/install-tools.ps1 | iex',
  linux: 'curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash',
}

const tools: Record<Os, Tool[]> = {
  macos: [
    {
      name: 'Node.js 22+',
      used: 'Runs the npm CLIs',
      install: 'brew install node',
      verify: 'node --version',
      scope: 'User',
    },
    {
      name: 'D2',
      used: 'Architecture diagrams',
      install: 'brew install d2',
      verify: 'd2 --version',
      scope: 'User',
    },
    {
      name: 'Graphviz',
      used: 'Dense graphs (dot)',
      install: 'brew install graphviz',
      verify: 'dot -V',
      scope: 'User',
    },
    {
      name: 'Excalidraw CLI',
      used: 'Render .excalidraw/Mermaid to PNG/SVG',
      install: 'npm install -g @excalidraw/cli',
      verify: 'excalidraw --version',
      scope: 'User',
    },
    {
      name: 'Mermaid CLI',
      used: 'Render Mermaid to PNG/SVG/PDF',
      install: 'npm install -g @mermaid-js/mermaid-cli',
      verify: 'mmdc --version',
      scope: 'User',
    },
    {
      name: 'LibreOffice (optional)',
      used: 'PowerPoint fidelity checks',
      install: 'brew install --cask libreoffice',
      verify: 'soffice --version',
      scope: 'User',
    },
  ],
  windows: [
    {
      name: 'Node.js 22+',
      used: 'Runs the npm CLIs',
      install: 'winget install --id OpenJS.NodeJS.LTS -e',
      verify: 'node --version',
      scope: 'Machine — may prompt for admin',
    },
    {
      name: 'D2',
      used: 'Architecture diagrams',
      install: 'winget install --id Terrastruct.D2 -e --scope user',
      verify: 'd2 --version',
      scope: 'User',
      scopeNote: '%LOCALAPPDATA%\\Programs\\D2',
    },
    {
      name: 'Graphviz',
      used: 'Dense graphs (dot)',
      install: 'winget install --id Graphviz.Graphviz -e',
      verify: 'dot -V',
      scope: 'Machine — may prompt for admin',
    },
    {
      name: 'Excalidraw CLI',
      used: 'Render .excalidraw/Mermaid to PNG/SVG',
      install: 'npm install -g @excalidraw/cli',
      verify: 'excalidraw --version',
      scope: 'User',
      scopeNote: '%APPDATA%\\npm',
    },
    {
      name: 'Mermaid CLI',
      used: 'Render Mermaid to PNG/SVG/PDF',
      install: 'npm install -g @mermaid-js/mermaid-cli',
      verify: 'mmdc --version',
      scope: 'User',
      scopeNote: '%APPDATA%\\npm',
    },
    {
      name: 'LibreOffice (optional)',
      used: 'PowerPoint fidelity checks',
      install: 'winget install --id TheDocumentFoundation.LibreOffice -e',
      verify: 'soffice --version',
      scope: 'Machine',
    },
  ],
  linux: [
    {
      name: 'Node.js 22+',
      used: 'Runs the npm CLIs',
      install: 'brew install node',
      distro: ['NodeSource / nvm'],
      verify: 'node --version',
    },
    {
      name: 'D2',
      used: 'Architecture diagrams',
      install: 'brew install d2',
      distro: ['curl -fsSL https://d2lang.com/install.sh | sh'],
      verify: 'd2 --version',
    },
    {
      name: 'Graphviz',
      used: 'Dense graphs (dot)',
      install: 'brew install graphviz',
      distro: ['sudo apt install graphviz', 'sudo dnf install graphviz'],
      verify: 'dot -V',
    },
    {
      name: 'Excalidraw CLI',
      used: 'Render .excalidraw/Mermaid to PNG/SVG',
      install: 'npm install -g @excalidraw/cli',
      distro: [],
      verify: 'excalidraw --version',
    },
    {
      name: 'Mermaid CLI',
      used: 'Render Mermaid to PNG/SVG/PDF',
      install: 'npm install -g @mermaid-js/mermaid-cli',
      distro: [],
      verify: 'mmdc --version',
    },
    {
      name: 'LibreOffice (optional)',
      used: 'PowerPoint fidelity checks',
      install: 'brew install --cask libreoffice',
      distro: ['sudo apt install libreoffice'],
      verify: 'soffice --version',
    },
  ],
}

const active = ref<Os>('macos')
const tabRefs = ref<HTMLButtonElement[]>([])

function select(os: Os, focus = false): void {
  active.value = os
  try {
    localStorage.setItem(STORAGE_KEY, os)
  } catch {
    // Storage can be blocked; the selected tab still works for this visit.
  }
  if (focus) {
    void nextTick(() => {
      tabRefs.value[tabs.findIndex((tab) => tab.id === os)]?.focus()
    })
  }
}

function onTabKeydown(event: KeyboardEvent): void {
  const index = tabs.findIndex((tab) => tab.id === active.value)
  let next = index
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
  else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = tabs.length - 1
  else return
  event.preventDefault()
  select(tabs[next].id, true)
}

onMounted(() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'macos' || saved === 'windows' || saved === 'linux') {
      active.value = saved
      return
    }
  } catch {
    // Ignore storage errors and fall back to user-agent detection.
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } }
  const platform = `${nav.userAgentData?.platform ?? ''} ${nav.platform ?? ''} ${nav.userAgent ?? ''}`
  if (/Windows|Win32|Win64/i.test(platform)) active.value = 'windows'
  else if (/Mac/i.test(platform)) active.value = 'macos'
  else if (/Linux|X11/i.test(platform)) active.value = 'linux'
})
</script>

<template>
  <div class="dt">
    <div class="dt-tabs" role="tablist" aria-label="Operating system" @keydown="onTabKeydown">
      <button
        v-for="tab in tabs"
        :id="`dt-tab-${tab.id}`"
        :key="tab.id"
        ref="tabRefs"
        type="button"
        role="tab"
        :aria-selected="active === tab.id"
        :aria-controls="`dt-panel-${tab.id}`"
        :tabindex="active === tab.id ? 0 : -1"
        :class="{ on: active === tab.id }"
        @click="select(tab.id)"
      >
        {{ tab.label }}
      </button>
    </div>

    <div
      v-for="tab in tabs"
      v-show="active === tab.id"
      :id="`dt-panel-${tab.id}`"
      :key="tab.id"
      class="dt-panel"
      role="tabpanel"
      :aria-labelledby="`dt-tab-${tab.id}`"
    >
      <p v-if="tab.id === 'macos'">Install everything (requires Homebrew):</p>
      <p v-else-if="tab.id === 'windows'">
        Install everything in PowerShell (requires winget / App Installer):
      </p>
      <p v-else>Install everything (requires Homebrew on Linux):</p>

      <div class="dt-command">
        <CopyCommand :command="oneLiners[tab.id]" :prompt="tab.id === 'windows' ? 'PS>' : '$'" />
      </div>

      <p v-if="tab.id === 'windows'">
        Prefer to read first: download
        <a :href="withBase('/install-tools.ps1')">install-tools.ps1</a>, inspect, then run it.
        <code>-WithOffice</code> adds LibreOffice, <code>-DryRun</code> previews.
      </p>
      <p v-else>
        Prefer to read first: download
        <a :href="withBase('/install-tools.sh')">install-tools.sh</a>, inspect, then run it. Add
        <code>--with-office</code> for LibreOffice, <code>--dry-run</code> to preview.
      </p>

      <p v-if="tab.id === 'linux'">
        Same script as macOS. Prefer distro packages? Use the table's alternatives — note
        <code>apt</code>/<code>dnf</code> need sudo and distro Node is often older than 22, so check
        <code>node --version</code> first.
      </p>

      <table v-if="tab.id === 'linux'">
        <thead>
          <tr>
            <th>Tool</th>
            <th>Used for</th>
            <th>Install (Homebrew)</th>
            <th>Distro alternative</th>
            <th>Verify</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="tool in tools.linux" :key="tool.name">
            <td>{{ tool.name }}</td>
            <td>{{ tool.used }}</td>
            <td><code>{{ tool.install }}</code></td>
            <td>
              <template v-if="tool.distro && tool.distro.length">
                <template v-for="(alt, index) in tool.distro" :key="alt">
                  <span v-if="index"> / </span><code>{{ alt }}</code>
                </template>
              </template>
              <template v-else>—</template>
            </td>
            <td><code>{{ tool.verify }}</code></td>
          </tr>
        </tbody>
      </table>

      <table v-else>
        <thead>
          <tr>
            <th>Tool</th>
            <th>Used for</th>
            <th>Install</th>
            <th>Verify</th>
            <th>Scope</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="tool in tools[tab.id]" :key="tool.name">
            <td>{{ tool.name }}</td>
            <td>{{ tool.used }}</td>
            <td><code>{{ tool.install }}</code></td>
            <td><code>{{ tool.verify }}</code></td>
            <td>
              {{ tool.scope
              }}<template v-if="tool.scopeNote"> (<code>{{ tool.scopeNote }}</code>)</template>
            </td>
          </tr>
        </tbody>
      </table>

      <p v-if="tab.id === 'macos'">
        <strong>Notes:</strong> Mermaid CLI renders through a headless Chrome — the installer uses
        your existing Chrome/Edge if present, otherwise fetches
        <code>chrome-headless-shell</code>. Excalidraw CLI also drives an installed
        Chrome/Edge/Firefox. <strong>Uninstall:</strong> <code>brew uninstall &lt;tool&gt;</code>,
        <code>npm uninstall -g &lt;package&gt;</code>.
      </p>
      <p v-else-if="tab.id === 'windows'">
        <strong>Notes:</strong> if Node is already installed, the admin prompt never appears. Open a
        new terminal after installing so PATH updates apply. Mermaid CLI uses existing Chrome/Edge
        if present, otherwise the installer fetches <code>chrome-headless-shell</code>.
        <strong>Uninstall:</strong> <code>winget uninstall --id &lt;id&gt;</code>,
        <code>npm uninstall -g &lt;package&gt;</code>.
      </p>
      <p v-else>
        <strong>Notes:</strong> if <code>npm install -g</code> hits permission errors with distro
        Node, set a user prefix (<code>npm config set prefix ~/.local</code>) and ensure
        <code>~/.local/bin</code> is on PATH — never <code>sudo npm</code>. Mermaid CLI needs a
        Chrome/Chromium; the installer fetches <code>chrome-headless-shell</code> if none is found.
      </p>
    </div>
  </div>
</template>

<style scoped>
.dt {
  width: 100%;
}
.dt-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  margin: 4px 0 18px;
  border-radius: 999px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
}
.dt-tabs button {
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  padding: 6px 14px;
  border: 0;
  border-radius: 999px;
  color: var(--vp-c-text-2);
  background: transparent;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
}
.dt-tabs button:hover {
  color: var(--vp-c-text-1);
}
.dt-tabs button.on {
  background: var(--vp-c-brand-3);
  color: #ffffff;
}
.dt-command {
  margin: 10px 0 14px;
}
.dt-panel :deep(table) {
  margin-top: 14px;
}
</style>
