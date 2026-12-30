<template lang="pug">
  //- A ring that fills from twelve o'clock, by turning alone: each half of it
  //- is uncovered by the other half's drawing turning into its window. (A
  //- growing dash is laid out and painted anew in every picture; two turning
  //- layers are the graphics chip's work.)
  span.sweep(:class="{ mirror }" :style="place" aria-hidden="true")
    span.win.first
      svg.turn(:viewBox="box")
        path(v-if="edge" :d="LEFT" :stroke="edge" :stroke-width="edgeWidth")
        path(:d="LEFT" :stroke="color" :stroke-width="width")
    span.win.second
      svg.turn(:viewBox="box")
        path(v-if="edge" :d="RIGHT" :stroke="edge" :stroke-width="edgeWidth")
        path(:d="RIGHT" :stroke="color" :stroke-width="width")
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  /** Centre and radius, in the units of the drawing it lies on… */
  cx: number
  cy: number
  r: number
  /** …whose box this is (its viewBox). */
  view: readonly [number, number, number, number]
  color: string
  width: number
  edge?: string
  edgeWidth?: number
  /** Fills to the left first. */
  mirror?: boolean
}>(), { edge: '', edgeWidth: 0, mirror: false })

const half = computed(() => props.r + Math.max(props.width, props.edgeWidth) / 2 + 1)
const box = computed(() => `0 0 ${half.value * 2} ${half.value * 2}`)
const arc = (side: 0 | 1): string => {
  const c = half.value
  return `M${c} ${c - props.r}A${props.r} ${props.r} 0 0 ${side} ${c} ${c + props.r}`
}
const LEFT = computed(() => arc(0))
const RIGHT = computed(() => arc(1))
const place = computed(() => {
  const [x, y, w, h] = props.view
  const c = half.value
  return {
    left: `${((props.cx - c - x) / w) * 100}%`,
    top: `${((props.cy - c - y) / h) * 100}%`,
    width: `${((c * 2) / w) * 100}%`,
    height: `${((c * 2) / h) * 100}%`
  }
})
</script>

<style scoped lang="sass">
// One clock for all of it (`--sweep`, the glyph's own beat): empty to 12 %,
// full at 78 %, gone by 90 %. At rest it is not there: the glyph's standing
// ring says "hold" then.
.sweep
  position: absolute
  opacity: 0
  animation: sweep-show var(--sweep, 2.4s) linear infinite
  &.mirror
    transform: scaleX(-1)
.win
  position: absolute
  top: 0
  width: 50%
  height: 100%
  overflow: hidden
.first
  left: 50%
  .turn
    left: -100%
    animation: sweep-first var(--sweep, 2.4s) linear infinite
.second
  left: 0
  .turn
    left: 0
    animation: sweep-second var(--sweep, 2.4s) linear infinite
.turn
  position: absolute
  top: 0
  width: 200%
  height: 100%
  fill: none
@keyframes sweep-show
  0%, 12%
    opacity: 0
  13%, 84%
    opacity: 1
  90%, 100%
    opacity: 0
@keyframes sweep-first
  0%, 12%
    transform: rotate(0deg)
  45%, 100%
    transform: rotate(180deg)
@keyframes sweep-second
  0%, 45%
    transform: rotate(0deg)
  78%, 100%
    transform: rotate(180deg)
@media (prefers-reduced-motion: reduce)
  .sweep, .turn
    animation: none
</style>
