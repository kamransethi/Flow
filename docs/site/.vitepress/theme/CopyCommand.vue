<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    command: string
    prompt?: string
  }>(),
  { prompt: '$' },
)

const copied = ref(false)
const codeEl = ref<HTMLElement | null>(null)

async function copy(command: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(command)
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
  <div class="cc">
    <span class="cc-prompt" aria-hidden="true">{{ prompt }}</span>
    <code ref="codeEl" class="cc-code">{{ command }}</code>
    <button
      type="button"
      class="cc-copy"
      :class="{ done: copied }"
      :aria-label="copied ? 'Command copied' : `Copy command: ${command}`"
      @click="copy(command)"
    >
      {{ copied ? 'Copied' : 'Copy' }}
    </button>
    <span class="cc-sr" aria-live="polite">{{ copied ? 'Command copied to clipboard' : '' }}</span>
  </div>
</template>

<style scoped>
.cc {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 10px 10px 16px;
  border-radius: 14px;
  background: #0f0f11;
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.cc-prompt {
  flex: none;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  font-weight: 700;
  color: #64d2ff;
}
.cc-code {
  flex: 1;
  min-width: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  line-height: 1.55;
  color: #f5f5f7;
  background: transparent;
  padding: 0;
}
.cc-copy {
  flex: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 14px;
  border: 0;
  border-radius: 10px;
  background: #0a84ff;
  color: #ffffff;
  cursor: pointer;
  transition: background 0.15s;
}
.cc-copy:hover {
  background: #2997ff;
}
.cc-copy.done {
  background: #248a3d;
  color: #ffffff;
}
.cc-copy:focus-visible {
  outline: 2px solid #64d2ff;
  outline-offset: 2px;
}
.cc-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
