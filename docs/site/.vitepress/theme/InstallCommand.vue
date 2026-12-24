<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'

type Os = 'unix' | 'windows'

const FALLBACK_ORIGIN = 'https://kamransethi.github.io'
const os = ref<Os>('unix')
const origin = ref(FALLBACK_ORIGIN)
const copied = ref(false)
const codeEl = ref<HTMLElement | null>(null)

onMounted(() => {
  const uaData = (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData
  const platform = uaData?.platform ?? navigator.userAgent
  if (/^Win|Windows/i.test(platform)) os.value = 'windows'
  if (window.location.protocol === 'https:') origin.value = window.location.origin
})

const command = computed(() => {
  const base = origin.value + withBase('/')
  return os.value === 'windows'
    ? `iwr -useb ${base}install.ps1 | iex`
    : `curl -fsSL ${base}install.sh | bash`
})
const prompt = computed(() => (os.value === 'windows' ? 'PS>' : '$'))

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(command.value)
  } catch {
    const range = document.createRange()
    const el = codeEl.value
    if (!el) return
    range.selectNodeContents(el)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    document.execCommand('copy')
  }
  copied.value = true
  window.setTimeout(() => (copied.value = false), 1800)
}
</script>

<template>
  <div class="ic">
    <div class="ic-tabs" role="tablist" aria-label="Operating system">
      <button
        type="button"
        role="tab"
        :aria-selected="os === 'unix'"
        :class="{ on: os === 'unix' }"
        @click="os = 'unix'"
      >
        macOS / Linux
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="os === 'windows'"
        :class="{ on: os === 'windows' }"
        @click="os = 'windows'"
      >
        Windows
      </button>
    </div>
    <div class="ic-box">
      <span class="ic-prompt" aria-hidden="true">{{ prompt }}</span>
      <code ref="codeEl">{{ command }}</code>
      <button type="button" class="ic-copy" :class="{ done: copied }" @click="copy">
        {{ copied ? 'Copied' : 'Copy' }}
      </button>
      <span class="ic-sr" aria-live="polite">{{ copied ? 'Command copied to clipboard' : '' }}</span>
    </div>
    <p class="ic-note">
      Installs into VS Code Desktop on macOS, Windows and Linux. Reload the editor and open any
      <b>.md</b> file. Re-run the command to update.
    </p>
  </div>
</template>

<style scoped>
.ic {
  width: 100%;
  max-width: 580px;
}
.ic-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  margin-bottom: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.ic-tabs button {
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 14px;
  border: 0;
  border-radius: 999px;
  color: #a1a1a6;
  background: transparent;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.ic-tabs button:hover {
  color: #f5f5f7;
}
.ic-tabs button.on {
  background: #f5f5f7;
  color: #000;
}
.ic-box {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 12px 12px 18px;
  border-radius: 14px;
  background: #111113;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 20px 50px -20px rgba(0, 0, 0, 0.8);
}
.ic-prompt {
  flex: none;
  font-family: var(--vp-font-family-mono);
  font-size: 14px;
  color: #2997ff;
}
.ic-box code {
  flex: 1;
  min-width: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.5;
  color: #f5f5f7;
}
.ic-copy {
  flex: none;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  padding: 8px 16px;
  border: 0;
  border-radius: 10px;
  background: #0071e3;
  color: #fff;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.ic-copy:hover {
  background: #147ce5;
}
.ic-copy.done {
  background: #30d158;
  color: #04150c;
}
.ic-tabs button:focus-visible,
.ic-copy:focus-visible {
  outline: 2px solid #2997ff;
  outline-offset: 2px;
}
.ic-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.ic-note {
  margin: 12px 0 0;
  font-size: 13.5px;
  line-height: 1.55;
  color: #a1a1a6;
}
.ic-note b {
  color: #f5f5f7;
  font-weight: 600;
}
</style>
