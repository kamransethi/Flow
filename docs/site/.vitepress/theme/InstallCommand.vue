<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import CopyCommand from './CopyCommand.vue'

type Os = 'unix' | 'windows'

const FALLBACK_ORIGIN = 'https://kamransethi.github.io'
const os = ref<Os>('unix')
const origin = ref(FALLBACK_ORIGIN)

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
    <CopyCommand :command="command" :prompt="os === 'windows' ? 'PS>' : '$'" />
    <p class="ic-note">
      Installs the latest Flow release into VS Code Desktop on macOS, Windows or Linux. Reload VS
      Code, then open any <b>.md</b> file. Re-run the command to update.
    </p>
    <p class="ic-note">
      Prefer your editor's UI? Install <b>Flow Markdown Editor</b> from the VS Code Marketplace or
      Open VSX. That way updates arrive automatically.
    </p>
  </div>
</template>

<style scoped>
.ic {
  width: 100%;
}
.ic-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  margin-bottom: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.ic-tabs button {
  font: inherit;
  font-size: 13px;
  font-weight: 500;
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
  background: #0a84ff;
  color: #ffffff;
}
.ic-tabs button:focus-visible {
  outline: 2px solid #64d2ff;
  outline-offset: 2px;
}
.ic-note {
  margin: 10px 0 0;
  font-size: 13.5px;
  line-height: 1.55;
  color: #a1a1a6;
}
.ic-note b {
  color: #f5f5f7;
  font-weight: 600;
}
</style>
