<template lang="pug">
  div.render-stats(aria-hidden="true")
    span.fps(:class="fpsClass") {{ fps === null ? '–' : fps }} fps
    span {{ group(triangles) }} tris
    span {{ group(calls) }} calls
    span(v-if="skill") {{ skill }}
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getRenderer, hasRenderer } from '@/game/engine/renderer'
import { currentMission } from '@/game/boot'

/**
 * The game's frame rate, triangles and draw calls, and in a mission the live
 * skill score with what it does to the machines (a debug readout: with
 * cheats on, on a localhost only, `CheatLayer.vue`). The numbers are the
 * renderer's own, everything one frame draws (outlines and the arm included).
 * The renderer never resets them by itself (`autoReset` off), so this does,
 * once a frame. With the game paused nothing is drawn: the frame rate shows a
 * dash and the last frame's numbers stay.
 */
const EVERY_MS = 500

const fps = ref<number | null>(null)
const triangles = ref(0)
const calls = ref(0)
const skill = ref('')
const fpsClass = computed(() => fps.value === null ? '' : fps.value >= 55 ? 'good' : fps.value >= 30 ? 'fair' : 'poor')
const group = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',')

let raf = 0
let since = 0
let drawn = 0
let last = { triangles: 0, calls: 0 }

const tick = (now: number): void => {
  raf = requestAnimationFrame(tick)
  if (hasRenderer()) {
    const info = getRenderer().info
    if (info.render.calls > 0) {
      drawn++
      last = { triangles: info.render.triangles, calls: info.render.calls }
      info.reset()
    }
  }
  if (now - since < EVERY_MS) return
  fps.value = drawn ? Math.round(drawn * 1000 / (now - since)) : null
  triangles.value = last.triangles
  calls.value = last.calls
  skill.value = currentMission()?.foresight?.describe() ?? ''
  since = now
  drawn = 0
}

onMounted(() => {
  // What piled up before the first frame it watches is none of a frame's
  if (hasRenderer()) getRenderer().info.reset()
  since = performance.now()
  raf = requestAnimationFrame(tick)
})
onUnmounted(() => cancelAnimationFrame(raf))
</script>

<style scoped lang="sass">
.render-stats
  position: fixed
  left: calc(var(--safe-left) + 0.5rem)
  bottom: calc(env(safe-area-inset-bottom, 0px) + 0.5rem)
  z-index: 10000
  display: flex
  gap: 0.75rem
  padding: 0.25rem 0.6rem
  border-radius: 0.4rem
  background: rgba(14, 18, 32, 0.92)
  color: #f4efe0
  font-size: 0.8rem
  font-weight: 700
  font-variant-numeric: tabular-nums
  white-space: nowrap
  pointer-events: none
.good
  color: #6ee7a0
.fair
  color: #ffd447
.poor
  color: #ff8a8a
</style>
