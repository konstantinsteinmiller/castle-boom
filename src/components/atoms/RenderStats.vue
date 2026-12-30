<template lang="pug">
  div.render-stats(aria-hidden="true")
    table.kinds(v-if="open")
      thead
        tr
          th what
          th things
          th picture
          th shadows
          th unseen
          th calls
          th share
      tbody
        tr(v-for="r in rows" :key="r.kind" :class="{ none: !r.picture && !r.shadow }")
          td {{ r.kind }}
          td {{ group(r.things) }}
          td {{ group(r.picture) }}
          td {{ group(r.shadow) }}
          td {{ group(r.unseen) }}
          td {{ r.calls }}
          td {{ Math.round((r.picture + r.shadow) / total * 100) }}%
        tr.sum
          td all
          td
          td {{ group(sum('picture')) }}
          td {{ group(sum('shadow')) }}
          td {{ group(sum('unseen')) }}
          td {{ sum('calls') }}
          td
    button.line(type="button" tabindex="-1" @click="toggle")
      span.fps(:class="fpsClass") {{ fps === null ? '–' : fps }} fps
      span {{ group(triangles) }} tris
      span {{ group(calls) }} calls
      span.more {{ open ? '▾' : '▸' }}
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { getRenderer, hasRenderer } from '@/game/engine/renderer'
import { countDraws, type Row } from '@/game/battle/drawList'
import { safeGetBool, safeRemoveItem, safeSetItem } from '@/utils/safeStorage'

/**
 * The game's frame rate, triangles and draw calls (a debug
 * readout, always there on a localhost and nowhere else, `GameScene.vue`). The numbers are the
 * renderer's own, everything one frame draws. A click opens the list of what they are made
 * of (`drawList.ts`): one frame in every half second is counted draw by draw.
 * The renderer never resets them by itself (`autoReset` off), so this does,
 * once a frame. With the game paused nothing is drawn: the frame rate shows a
 * dash and the last frame's numbers stay.
 */
const EVERY_MS = 500
const KEY = 'drawList'

const fps = ref<number | null>(null)
const triangles = ref(0)
const calls = ref(0)
const open = ref(safeGetBool(KEY))
const rows = shallowRef<Row[]>([])
const fpsClass = computed(() => fps.value === null ? '' : fps.value >= 55 ? 'good' : fps.value >= 30 ? 'fair' : 'poor')
const group = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',')
const sum = (k: 'picture' | 'shadow' | 'unseen' | 'calls'): number => rows.value.reduce((a, r) => a + r[k], 0)
const total = computed(() => sum('picture') + sum('shadow') || 1)
const toggle = (): void => {
  open.value = !open.value
  if (open.value) safeSetItem(KEY, 'true'); else safeRemoveItem(KEY)
}

let raf = 0
let since = 0
let drawn = 0
let last = { triangles: 0, calls: 0 }
let counted: (() => Row[]) | null = null

const tick = (now: number): void => {
  raf = requestAnimationFrame(tick)
  if (hasRenderer()) {
    const info = getRenderer().info
    if (info.render.calls > 0) {
      drawn++
      last = { triangles: info.render.triangles, calls: info.render.calls }
      info.reset()
      if (counted) { rows.value = counted(); counted = null }
    }
  }
  if (now - since < EVERY_MS) return
  fps.value = drawn ? Math.round(drawn * 1000 / (now - since)) : null
  triangles.value = last.triangles
  calls.value = last.calls
  since = now
  drawn = 0
  if (open.value && !counted && hasRenderer()) counted = countDraws(getRenderer())
}

onMounted(() => {
  // What piled up before the first frame it watches is none of a frame's
  if (hasRenderer()) getRenderer().info.reset()
  since = performance.now()
  raf = requestAnimationFrame(tick)
})
onUnmounted(() => { cancelAnimationFrame(raf); counted?.() })
</script>

<style scoped lang="sass">
.render-stats
  position: fixed
  left: calc(var(--safe-left) + 0.5rem)
  bottom: calc(env(safe-area-inset-bottom, 0px) + 0.5rem)
  z-index: 10000
  border-radius: 0.4rem
  background: rgba(14, 18, 32, 0.92)
  color: #f4efe0
  font-size: 0.8rem
  font-weight: 700
  font-variant-numeric: tabular-nums
  white-space: nowrap
  pointer-events: none
// (On a tall screen the balls are down there: under the bars instead.)
@media (orientation: portrait)
  .render-stats
    top: calc(env(safe-area-inset-top, 0px) + 8.1rem)
    bottom: auto
    display: flex
    flex-direction: column-reverse
  .kinds
    margin: 0 0.4rem 0.3rem !important
    font-size: 0.56rem !important
    th, td:not(:first-child)
      padding-left: 0.4rem !important
.line
  display: flex
  gap: 0.75rem
  padding: 0.25rem 0.6rem
  pointer-events: auto
  cursor: pointer
.kinds
  margin: 0.3rem 0.5rem 0
  font-size: 0.68rem
  line-height: 1.3
  border-spacing: 0
  th, td
    padding: 0 0 0 0.6rem
    text-align: right
    &:first-child
      padding-left: 0
      text-align: left
  th
    color: #ffd447
  .none
    color: #a9afc4
  .sum td
    border-top: 1px solid #59617d
.good
  color: #6ee7a0
.fair
  color: #ffd447
.poor
  color: #ff8a8a
</style>
