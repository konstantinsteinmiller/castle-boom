<template lang="pug">
  //- A lesson's marked moment (`hud.blockCue` / `hud.slideCue`): the rest of the
  //- view goes dark and only the one input that matters shows through — its HUD
  //- button (with its key on a desktop) and the mouse / Space glyph (`InputCue`).
  //- Drawn in the marks' pen: flat gold on ink, no glow (owner, 2026-12-25).
  //- The dark is one still drawing with holes in it; what moves round a hole
  //- (ripple, turning arcs, arrows) are small boxes of their own over it.
  Transition(name="spot")
    div.freeze-spot(v-if="act" :class="{ hit: hud.slideCueHit }" aria-hidden="true")
      svg.dark(:viewBox="`0 0 ${vw} ${vh}`" preserveAspectRatio="none")
        path(:d="shade" fill-rule="evenodd" fill="rgba(6, 9, 24, 0.7)")
      div.hole(v-for="(h, i) in holes" :key="i" :style="{ transform: `translate(${h.x.toFixed(1)}px, ${h.y.toFixed(1)}px)`, '--half': `${half(h)}px` }")
        svg.ripple(:viewBox="boxOf(h)")
          circle(:r="h.r")
        svg.still(:viewBox="boxOf(h)")
          circle.ink(:r="h.r")
          circle.fine(:r="h.r - 9")
        //- Four arcs that turn slowly, a bead of light in each gap
        svg.turn(:viewBox="boxOf(h)")
          circle.gold(:r="h.r" pathLength="360")
          circle.bead(v-for="a in 4" :key="a" r="3.4" :transform="`rotate(${a * 90 - 45}) translate(${h.r} 0)`")
        //- The button's arrows: outside the ring, from the screen's middle
        span.point(v-for="a in h.arrows" :key="a" :style="{ transform: `rotate(${a}deg) translateY(${-h.r - 44}px)` }")
          CueArrow.arrow
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { hud } from '@/game/state/hud'
import CueArrow from './CueArrow.vue'

/** `arrows`: how each arrow round it stands off (degrees, 0: straight above). */
interface Hole { x: number, y: number, r: number, arrows: number[] }

/** The HUD button the held moment waits on (`ActionButtons`' data-spot). */
const act = computed(() => hud.phase !== 'play' ? '' : hud.blockCue ? 'block' : hud.slideCue ? 'slide' : '')
const vw = ref(window.innerWidth)
const vh = ref(window.innerHeight)
const holes = ref<Hole[]>([])

/** A ring round all of these, `pad` px off them. */
const holeOf = (els: Array<Element | null>, pad: number): Hole | null => {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const el of els) {
    const r = el?.getBoundingClientRect()
    if (!r || r.width <= 0 || r.height <= 0) continue
    x0 = Math.min(x0, r.left)
    y0 = Math.min(y0, r.top)
    x1 = Math.max(x1, r.right)
    y1 = Math.max(y1, r.bottom)
  }
  if (x1 < x0) return null
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.hypot(x1 - x0, y1 - y0) / 2 + pad, arrows: [] }
}
/** Three arrows on the side the screen's middle is on: never over its edge. */
const pointAt = (h: Hole): void => {
  const mid = Math.round((Math.atan2(vw.value / 2 - h.x, h.y - vh.value / 2) * 180) / Math.PI)
  h.arrows = [mid - 34, mid, mid + 34]
}
/** Half the box round a hole's marks, its lines included. */
const half = (h: Hole): number => Math.ceil(h.r + 12)
const boxOf = (h: Hole): string => `${-half(h)} ${-half(h)} ${half(h) * 2} ${half(h) * 2}`
/** The dark: the whole view, less a circle for each hole. */
const shade = computed(() => `M0 0H${vw.value}V${vh.value}H0Z` + holes.value.map(h =>
  `M${(h.x - h.r).toFixed(1)} ${h.y.toFixed(1)}a${h.r.toFixed(1)} ${h.r.toFixed(1)} 0 1 0 ${(h.r * 2).toFixed(1)} 0a${h.r.toFixed(1)} ${h.r.toFixed(1)} 0 1 0 ${(-h.r * 2).toFixed(1)} 0Z`).join(''))
const same = (a: Hole[], b: Hole[]): boolean => a.length === b.length && a.every((h, i) =>
  Math.abs(h.x - b[i]!.x) < 1 && Math.abs(h.y - b[i]!.y) < 1 && Math.abs(h.r - b[i]!.r) < 1)
// Followed ten times a second: the layout can turn, and a button can move. (In
// every picture it was measured, compared and drawn anew for nothing.)
const LOOK_MS = 100
let raf = 0
let looked = -Infinity
const step = (): void => {
  raf = requestAnimationFrame(step)
  const now = performance.now()
  if (now - looked < LOOK_MS) return
  looked = now
  vw.value = window.innerWidth
  vh.value = window.innerHeight
  const out: Hole[] = []
  // (Round, so a circle hugs it: its box's diagonal would stand far off)
  const btn = holeOf([document.querySelector(`[data-spot="${act.value}"]`)], 0)
  if (btn) {
    btn.r = btn.r / Math.SQRT2 + 12
    pointAt(btn)
    out.push(btn)
  }
  // The glyph with the arrow that presses it, both inside the ring. (Its frame
  // holds still while the glyph in it bounces.)
  const cue = document.querySelector('.input-cue')
  const box = holeOf([cue, cue?.querySelector('.press') ?? null], 12)
  if (box) out.push({ ...box, y: Math.round(box.y / 8) * 8 })
  if (!same(out, holes.value)) holes.value = out
}
watch(act, a => {
  cancelAnimationFrame(raf)
  looked = -Infinity
  if (a) step()
}, { immediate: true })
onUnmounted(() => cancelAnimationFrame(raf))
</script>

<style scoped lang="sass">
.freeze-spot
  position: absolute
  inset: 0
  z-index: 3
  pointer-events: none
.dark
  position: absolute
  inset: 0
  width: 100%
  height: 100%
.hole
  position: absolute
  left: 0
  top: 0
  > svg
    position: absolute
    left: calc(-1 * var(--half))
    top: calc(-1 * var(--half))
    width: calc(2 * var(--half))
    height: calc(2 * var(--half))
    overflow: visible
circle
  fill: none
.ink
  stroke: #141a33
  stroke-width: 12
.gold
  stroke: #ffcf4a
  stroke-width: 5
  stroke-linecap: butt
  // Four arcs of 74 degrees, the gaps on the diagonals
  stroke-dasharray: 74 16
  stroke-dashoffset: -53
.bead
  fill: #fff3c0
.fine
  stroke: rgba(255, 243, 192, 0.4)
  stroke-width: 1.5
.turn
  animation: spot-turn 14s linear infinite
.ripple
  stroke: #ffcf4a
  stroke-width: 3
  opacity: 0
  animation: spot-ripple 1.6s ease-out infinite
.point
  position: absolute
  left: 0
  top: 0
.arrow
  position: absolute
  left: -17px
  top: -19px
  width: 34px
  height: 38px
  overflow: visible
  animation: spot-point 1s ease-in-out infinite
@keyframes spot-turn
  to
    transform: rotate(360deg)
@keyframes spot-ripple
  0%
    opacity: 0.7
    transform: scale(1)
  70%, 100%
    opacity: 0
    transform: scale(1.22)
@keyframes spot-point
  50%
    transform: translateY(9px)
.hit.spot-leave-active
  .gold
    stroke: #8dff7a
  .arrow
    opacity: 0
  .ripple
    stroke: #8dff7a
    animation: spot-ripple 0.4s ease-out both
.spot-enter-active, .spot-leave-active
  transition: opacity 0.18s
.spot-enter-from, .spot-leave-to
  opacity: 0
@media (prefers-reduced-motion: reduce)
  .turn, .ripple, .arrow
    animation: none
</style>
