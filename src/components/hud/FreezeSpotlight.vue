<template lang="pug">
  //- A lesson's marked moment (`hud.blockCue` / `hud.slideCue`): the rest of the
  //- view goes dark and only the one input that matters shows through — its HUD
  //- button (with its key on a desktop) and the mouse / Space glyph (`InputCue`).
  //- Drawn in the marks' pen: flat gold on ink, no glow (owner, 2026-12-25).
  Transition(name="spot")
    svg.freeze-spot(v-if="act" :class="{ hit: hud.slideCueHit }" aria-hidden="true" :viewBox="`0 0 ${vw} ${vh}`" preserveAspectRatio="none")
      defs
        mask#freeze-spot-mask(maskUnits="userSpaceOnUse" x="0" y="0" :width="vw" :height="vh")
          rect(x="0" y="0" :width="vw" :height="vh" fill="#fff")
          circle(v-for="(h, i) in holes" :key="i" :cx="h.x" :cy="h.y" :r="h.r" fill="#000")
      rect(x="0" y="0" :width="vw" :height="vh" fill="rgba(6, 9, 24, 0.7)" mask="url(#freeze-spot-mask)")
      g(v-for="(h, i) in holes" :key="`r${i}`" :transform="`translate(${h.x} ${h.y})`")
        circle.ripple(:r="h.r")
        circle.ink(:r="h.r")
        //- Four arcs that turn slowly, a bead of light in each gap
        g.turn
          circle.gold(:r="h.r" pathLength="360")
          circle.bead(v-for="a in 4" :key="a" r="3.4" :transform="`rotate(${a * 90 - 45}) translate(${h.r} 0)`")
        circle.fine(:r="h.r - 9")
        //- The button's arrows: outside the ring, from the screen's middle
        g.point(v-for="a in h.arrows" :key="a" :transform="`rotate(${a}) translate(0 ${-h.r - 44})`")
          CueArrow.arrow(x="-17" y="-19" width="34" height="38")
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
// Followed every frame: the layout can turn, and a button can move.
let raf = 0
const step = (): void => {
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
  holes.value = out
  raf = requestAnimationFrame(step)
}
watch(act, a => {
  cancelAnimationFrame(raf)
  if (a) step()
}, { immediate: true })
onUnmounted(() => cancelAnimationFrame(raf))
</script>

<style scoped lang="sass">
.freeze-spot
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  z-index: 3
  pointer-events: none
circle
  fill: none
.freeze-spot mask circle
  fill: #000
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
.arrow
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
