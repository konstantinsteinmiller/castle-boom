<template lang="pug">
  div.reticle(ref="el" aria-hidden="true")
    svg.r(viewBox="-60 -60 120 120" :class="{ busy: hud.phase === 'volley', away: hud.drawing && !hud.inked }")
      g.ink
        path(v-for="d in BRACKETS" :key="d" :d="d")
        path(:d="TICKS")
      g.paint
        path(v-for="d in BRACKETS" :key="d" :d="d")
        path.ticks(:d="TICKS")
      circle.dot-ink(r="5.4")
      circle.dot(r="3")
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { hud, link } from '@/game/battle/hud'

/** Where the volley goes: four brackets and four ticks pointing in, ink under
 *  white, so it reads on red brick, sky and snow. The battle moves it itself. */
const BRACKETS = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => `M${x! * 44} ${y! * 20} V${y! * 38} Q${x! * 44} ${y! * 44} ${x! * 38} ${y! * 44} H${x! * 20}`)
const TICKS = 'M0 -30 V-15 M0 30 V15 M-30 0 H-15 M30 0 H15'
const el = ref<HTMLElement | null>(null)
onMounted(() => { link.aimEl = el.value })
onUnmounted(() => { if (link.aimEl === el.value) link.aimEl = null })
</script>

<style scoped lang="sass">
.reticle
  position: absolute
  left: 0
  top: 0
  width: 0
  height: 0
  opacity: 0
  will-change: transform
.r
  position: absolute
  width: clamp(76px, 19vmin, 128px)
  aspect-ratio: 1
  translate: -50% -50%
  overflow: visible
  transition: scale 0.16s ease-out
  // The five leave one by one: it draws in while they do.
  &.busy
    scale: 0.8
  // (A lesson draws there.)
  &.away
    opacity: 0
// Somebody on the walls is in it: it closes on them, all in gold.
.reticle[data-spot='1']
  .r
    scale: 0.84
  .paint path
    stroke: var(--ui-gold)
  .dot
    fill: #fffdf4
path
  fill: none
  stroke-linecap: round
  stroke-linejoin: round
.ink path
  stroke: var(--ui-ink)
  stroke-width: 11
.paint path
  stroke: #fffdf4
  stroke-width: 5.5
.paint .ticks
  stroke: var(--ui-gold)
  stroke-width: 5
.dot-ink
  fill: var(--ui-ink)
.dot
  fill: var(--ui-gold)
</style>
