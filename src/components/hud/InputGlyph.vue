<template lang="pug">
  //- ── WASD cluster ──
  svg.glyph(v-if="kind === 'wasd'" viewBox="0 0 176 116" aria-hidden="true")
    g(v-for="k in WASD" :key="k.c" :transform="`translate(${k.x} ${k.y})`")
      path(:d="capD(2, 8, 54, 50)" class="lip")
      path(:d="capD(2, 2, 54, 50)" class="cap" :class="{ lit: k.c === litKey }")
      path(:d="tickD(2, 2, 54, 50)" class="tick" :class="{ lit: k.c === litKey }")
      text(x="29" y="36" class="label") {{ actionKeyLabel(k.c) }}

  //- ── A key and its taught alternate: 1 / Q (#174) ──
  svg.glyph(v-else-if="kind === 'key' && alt" viewBox="0 0 140 64" aria-hidden="true")
    g(v-for="(c, n) in [code, alt]" :key="c" :transform="`translate(${n * 80} 0)`")
      path(:d="capD(2, 10, 56, 52)" class="lip")
      path(:d="capD(2, 2, 56, 52)" class="cap")
      path(:d="tickD(2, 2, 56, 52)" class="tick")
      text(x="30" y="37" class="label") {{ n ? keyLabel(c) : actionKeyLabel(c) }}
    path(d="M77 12 L63 50" class="or")

  //- ── One key ──
  svg.glyph(v-else-if="kind === 'key'" :viewBox="isWide ? '0 0 124 64' : '0 0 60 64'" aria-hidden="true")
    path(:d="capD(2, 10, isWide ? 120 : 56, 52)" class="lip")
    path(:d="capD(2, 2, isWide ? 120 : 56, 52)" class="cap")
    path(:d="tickD(2, 2, isWide ? 120 : 56, 52)" class="tick")
    text(v-if="!isWide" x="30" y="37" class="label") {{ code ? actionKeyLabel(code) : label }}
    rect(v-else x="34" y="30" width="56" height="7" rx="3.5" class="spacebar")

  //- ── Mouse: the button to press lit and pushed in — a click, or a hold ──
  //- Every part that moves is a drawing of its own over the others (`.lay`),
  //- so moving it lays out and repaints nothing.
  div.glyph.stack(v-else-if="kind === 'mouse'" :style="boxStyle" aria-hidden="true" :class="`m-${mouseMode}`" :data-lit="lit ?? 'none'")
    div.fit
      template(v-if="drag || move")
        svg.lay.arrow.l(:viewBox="viewBox")
          path.chev(d="M6 56 L18 44 M6 56 L18 68")
        svg.lay.arrow.r(:viewBox="viewBox")
          path.chev(d="M134 56 L122 44 M134 56 L122 68")
      //- hold: a glow and a timer ring round the mouse, filling from twelve
      //- toward the lit side while the button stays down
      template(v-if="mouseMode === 'hold' && lit")
        svg.lay.m-glow(:viewBox="viewBox")
          defs
            radialGradient(:id="glowId")
              stop(offset="0.5" stop-color="#7ff4ff" stop-opacity="0")
              stop(offset="0.78" stop-color="#7ff4ff" stop-opacity="0.9")
              stop(offset="1" stop-color="#7ff4ff" stop-opacity="0")
          circle(:cx="MOUSE_MID.x" :cy="MOUSE_MID.y" r="62" :fill="`url(#${glowId})`")
        svg.lay(:viewBox="viewBox")
          path(v-for="p in MOUSE_HOLD[lit].timer" :key="p.cls" :class="p.cls" :d="p.d")
        svg.lay.m-stand(:viewBox="viewBox")
          path(v-for="p in MOUSE_HOLD[lit].stand" :key="p.cls" :class="p.cls" :d="p.d")
        SweepRing.m-fill(:cx="MOUSE_MID.x" :cy="MOUSE_MID.y" :r="MOUSE_HOLD_R" :view="view" color="#7ff4ff" :width="7" edge="#141a33" :edge-width="11" :mirror="lit === 'left'")
      div.lay(:class="{ sway: drag || move }")
        svg.lay(:viewBox="viewBox")
          rect.body(v-bind="MOUSE_BODY")
          //- the lit button's well: a dark rim shows round its top when it sinks
          path.well(v-if="lit" :d="MOUSE_BUTTONS[lit].d")
          path.btn(v-for="s in MOUSE_SIDES.filter(q => q !== lit)" :key="s" :d="MOUSE_BUTTONS[s].d" :data-button="s")
        svg.lay.m-press(v-if="lit" :viewBox="viewBox")
          path.hot(:d="MOUSE_BUTTONS[lit].d" :data-button="lit")
        //- pressed, it darkens: the same face over it, faded in
        svg.lay.m-press.m-dark(v-if="lit && mouseMode !== 'lit'" :viewBox="viewBox")
          path.hot-dark(:d="MOUSE_BUTTONS[lit].d")
        svg.lay(:viewBox="viewBox")
          line(x1="70" y1="12" x2="70" y2="52" class="seam")
          line(x1="41" y1="52" x2="99" y2="52" class="seam")
          rect(x="67.5" y="22" width="5" height="13" rx="2.5" class="wheel")
        //- the press: a ripple from the lit button's own centre
        svg.lay.m-ripple(v-if="lit && (mouseMode === 'click' || mouseMode === 'hold')" :viewBox="viewBox" :style="{ transformOrigin: at(MOUSE_BUTTONS[lit].cx, MOUSE_BUTTONS[lit].cy) }")
          circle(:cx="MOUSE_BUTTONS[lit].cx" :cy="MOUSE_BUTTONS[lit].cy" r="12")
      //- a click: marks thrown off the lit button's outer corner
      svg.lay.m-marks(v-if="lit && mouseMode === 'click'" :viewBox="viewBox")
        path(:d="MOUSE_BUTTONS[lit].marks")
      //- the button's key, a cap at the lower right: E for the left, Shift
      //- for the right (a trackpad, a school Chromebook with no mouse)
      //- a slash first: either works, never both together
      svg.lay(v-if="keyCap" :viewBox="viewBox")
        path.or(d="M131 52 L119 96")
        g.m-key(transform="translate(134 38)")
          path(:d="capD(0, 8, keyCap.w, 64)" class="lip")
          path(:d="capD(0, 0, keyCap.w, 64)" class="cap")
          path(:d="tickD(0, 0, keyCap.w, 64)" class="tick")
          text(:x="keyCap.w / 2" y="44" class="label key-big" :class="{ small: keyCap.text.length > 1 }") {{ keyCap.text }}

  //- ── Ghost joystick with a circling thumb ──
  div.glyph.stack(v-else-if="kind === 'joystick'" :style="boxStyle" aria-hidden="true")
    div.fit
      svg.lay(:viewBox="viewBox")
        circle(cx="60" cy="60" r="50" class="stick-base")
        circle(cx="60" cy="60" r="50" class="stick-rim")
      svg.lay.knob(:viewBox="viewBox")
        circle(cx="60" cy="60" r="20" class="stick-knob")
        circle(cx="54" cy="54" r="6" class="stick-shine")

  //- ── A finger tracing an ∞: drag to move (touch) ──
  //- Three drawings over each other: the hand is a layer of its own, so its
  //- ride repaints nothing (`glyphMotion.ts`). Unmoved, it rests on the ∞.
  div.glyph.inf(v-else-if="kind === 'infinity'" :class="{ still }" aria-hidden="true")
    div.inf-fit
      svg(:viewBox="INFINITY.viewBox")
        path.inf-halo(:d="INFINITY.d")
        path.inf-guide(:d="INFINITY.d")
      svg.inf-lit(:viewBox="INFINITY.viewBox")
        path.inf-streak(ref="streakEl" :d="INFINITY.d" :stroke-dasharray="INFINITY.dashArray" :stroke-dashoffset="INFINITY.dashRest")
      div.inf-ride(ref="handEl")
        svg(:viewBox="INFINITY.viewBox")
          g(:transform="INFINITY.hand")
            g.hand-outline
              rect(v-for="(r, i) in HAND" :key="`o${i}`" v-bind="r")
            g.hand-fill
              rect(v-for="(r, i) in HAND" :key="`f${i}`" v-bind="r")
            rect(x="62" y="10" width="16" height="10" rx="5" class="nail")

  //- ── A finger: tap or hold (dragging is the ∞'s) ──
  div.glyph.stack(v-else :style="boxStyle" aria-hidden="true")
    div.fit
      template(v-if="mode === 'tap'")
        svg.lay.ripple(:viewBox="viewBox" :style="{ transformOrigin: at(70, 18) }")
          circle(cx="70" cy="18" r="12")
        svg.lay.ripple.late(:viewBox="viewBox" :style="{ transformOrigin: at(70, 18) }")
          circle(cx="70" cy="18" r="12")
      //- hold: the timer ring round the fingertip (behind the hand), 3/4 full,
      //- and the fill that sweeps round it
      template(v-else)
        svg.lay(:viewBox="viewBox")
          path(v-for="p in FINGER_HOLD" :key="p.cls" :class="p.cls" :d="p.d")
        SweepRing.hold-ring(:cx="70" :cy="16" :r="28" :view="view" color="#ffffff" :width="3")
      svg.lay(:viewBox="viewBox" :class="mode === 'tap' ? 'press' : 'hold-press'")
        //- outline pass (thick, dark) then fill pass: overlapping parts read as one hand
        g.hand-outline
          rect(v-for="(r, i) in HAND" :key="`o${i}`" v-bind="r")
        g.hand-fill
          rect(v-for="(r, i) in HAND" :key="`f${i}`" v-bind="r")
        rect(x="62" y="10" width="16" height="10" rx="5" class="nail")
</template>

<script setup lang="ts">
/**
 * Wordless input glyphs for the control coach (and the pause menu's controls
 * panel): keycaps, the WASD cluster, a mouse with the button to press lit, a
 * finger tracing an ∞ (drag to move), and a finger that taps or holds.
 * Pure SVG + CSS, in the HUD's toon style (white fill,
 * navy outline, yellow = "press this"). Key LETTERS are drawn; words never are.
 * Whatever moves is a drawing of its own that is only shifted, turned, scaled
 * or faded: no glyph lays out or repaints anything while it plays.
 *
 * Every glyph must read in a single frozen frame (a screenshot, a player who
 * glances once, reduced motion): motion adds to the meaning, never carries
 * it alone. A hold is a timer ring standing 3/4 full, a tap a ripple, a move
 * an ∞ with the finger on it.
 *
 * The mouse says WHICH button first: only that one is coloured, solid (see
 * `glyphGeometry.ts` for how the old one was misread). A click presses it
 * once — it sinks into its well, a ripple leaves its centre, marks fly off its
 * corner. A hold keeps it down while a ring round the mouse (on a faint track
 * with a stopwatch tick, so any frame shows a timer) fills toward that side
 * and a glow builds, then lets go.
 */
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { actionKeyLabel, keyLabel } from '@/game/engine/keyLabels'
import { boundCode, shownAltCode } from '@/game/engine/keyBindings'
import { rideInfinity } from './glyphMotion'
import SweepRing from './SweepRing.vue'
import {
  FINGER_HOLD, HAND, INFINITY, MOUSE_BODY, MOUSE_BUTTONS, MOUSE_HOLD, MOUSE_HOLD_R, MOUSE_MID, MOUSE_SIDES, type MouseSide
} from './glyphGeometry'

const props = withDefaults(defineProps<{
  /** `joystick` is the old touch-move glyph, kept for callers; the coach draws `infinity`. */
  kind: 'wasd' | 'key' | 'mouse' | 'joystick' | 'finger' | 'infinity'
  /** key: the key's letter. */
  label?: string
  /** key: the physical key (`KeyE`); its letter follows the keyboard layout. */
  code?: string
  /** wasd: the key to press, lit yellow (its DEFAULT code, e.g. `KeyW`: forward). */
  litKey?: string
  /** key: the wide space bar. */
  wide?: boolean
  /** mouse: which button is lit (none: just move the mouse). */
  button?: 'left' | 'right' | 'none'
  /** mouse: sway with arrows, the button held down (drag to look). */
  drag?: boolean
  /** mouse: sway with arrows, no button (a captured mouse looks by moving). */
  move?: boolean
  /** mouse: a HOLD — the button sinks and stays down while a ring round the
   *  mouse fills and a glow builds, then lets go (charge, block). */
  hold?: boolean
  /** mouse: a CLICK — one short press and release, a ripple from the
   *  button's centre and marks off its corner. */
  click?: boolean
  /** finger: tap / hold. */
  mode?: 'tap' | 'hold'
  /** mouse: no key cap beside it (the capture glyph: that click takes the
   *  mouse, no key does). */
  noKey?: boolean
  /** infinity: the resting pose only. On a weak device's
   *  controls panel the ∞'s old SMIL clock repainted the whole filtered modal and
   *  its blurred backdrop every frame (2.6.4 playtests: a Mali-G52 phone at
   *  0–5 fps for 4 s after landing, the panel open over the game). */
  still?: boolean
}>(), { still: false, label: '', code: '', litKey: '', wide: false, button: 'left', drag: false, move: false, hold: false, click: false, mode: 'tap', noKey: false })

/** A machined keycap's outline: two corners cut (top left, bottom right), as
 *  on every plate of the UI. A stroke follows the cuts, so the edge is
 *  unbroken round them. */
const CUT = 12
const capD = (x: number, y: number, w: number, h: number): string =>
  `M${x + CUT} ${y} H${x + w} V${y + h - CUT} L${x + w - CUT} ${y + h} H${x} V${y + CUT} Z`
/** The two bracket ticks on the square corners (top right, bottom left). */
const tickD = (x: number, y: number, w: number, h: number): string =>
  `M${x + w - 14} ${y + 7} H${x + w - 7} V${y + 14} M${x + 7} ${y + h - 14} V${y + h - 7} H${x + 14}`
/** Physical keys: an AZERTY keyboard prints Z Q S D on them. */
const WASD = [
  { c: 'KeyW', x: 59, y: 0 },
  { c: 'KeyA', x: 0, y: 58 },
  { c: 'KeyS', x: 59, y: 58 },
  { c: 'KeyD', x: 118, y: 58 }
]
/** The space bar stays a bar only while the action is still on Space
 *  (`keyBindings.ts`); rebound, it is a key with its letter. */
const isWide = computed(() => props.wide && (!props.code || boundCode(props.code) === 'Space'))
/** A key's taught alternate, drawn as a second cap after a slash ("1 / Q":
 *  either, never both — a slash, not a plus). */
const alt = computed(() => props.kind === 'key' && props.code && !props.wide ? shownAltCode(props.code) : null)
/** The mouse button to press; none when the mouse only moves. */
const lit = computed<MouseSide | null>(() => props.move || props.button === 'none' ? null : props.button)
/** The lit button's key, as bound (`keyBindings.ts`: E fires, Shift
 *  blocks), drawn as a cap beside the mouse; Shift by its name, which is what
 *  a Chromebook's key prints. None for looking, or with `noKey`. */
const keyCap = computed(() => {
  if (props.kind !== 'mouse' || props.noKey || props.drag || !lit.value) return null
  const code = boundCode(lit.value === 'left' ? 'KeyE' : 'ShiftLeft')
  const text = code.startsWith('Shift') ? 'Shift' : keyLabel(code)
  const w = text.length > 1 ? 22 + text.length * 16 : 66
  // The mouse's hold ring reaches x 124; the cap stands right of it, as big
  // as a key glyph's, and the glyph widens to hold it.
  return { text, w, vw: 134 + w + 3 - 10 }
})
/** What the mouse glyph acts out. */
const mouseMode = computed(() => props.move ? 'move' : props.drag ? 'drag' : props.hold ? 'hold' : props.click ? 'click' : 'lit')
/** The box a layered glyph is drawn in (x, y, width, height). */
const view = computed((): readonly [number, number, number, number] => {
  if (props.kind === 'mouse') return keyCap.value ? [10, 0, keyCap.value.vw, 112] : [0, 0, 140, 112]
  return props.kind === 'joystick' ? [0, 0, 120, 120] : [0, 0, 140, 130]
})
const viewBox = computed(() => view.value.join(' '))
/** Its proportions, for the fit into whatever box holds it, and how far a
 *  step of the drawing's own units goes in per cent of it. */
const boxStyle = computed(() => ({ '--vw': view.value[2], '--vh': view.value[3] }))
/** A point of the drawing, as a transform origin. */
const at = (x: number, y: number): string => {
  const [vx, vy, w, h] = view.value
  return `${(((x - vx) / w) * 100).toFixed(2)}% ${(((y - vy) / h) * 100).toFixed(2)}%`
}
/** The hold glow's gradient, one per glyph on screen. */
const glowId = `mglow-${useId()}`
/** The ∞'s moving parts (`glyphMotion.ts`). */
const handEl = ref<HTMLElement | null>(null)
const streakEl = ref<SVGPathElement | null>(null)
let stopRide: (() => void) | null = null
const ride = (): void => {
  stopRide?.()
  stopRide = props.kind === 'infinity' && !props.still ? rideInfinity(handEl.value, streakEl.value) : null
}
onMounted(ride)
watch(() => [props.kind, props.still], ride, { flush: 'post' })
onUnmounted(() => stopRide?.())
</script>

<style scoped lang="sass">
.glyph
  display: block
  width: 100%
  height: 100%
  overflow: visible
// Drawings over each other, in a box of the glyph's own proportions as large
// as the place it is given allows (what an SVG does by itself).
.stack
  display: grid
  place-items: center
  aspect-ratio: var(--vw) / var(--vh)
  container-type: size
.fit
  position: relative
  width: 100%
  width: min(100cqw, 100cqh * var(--vw) / var(--vh))
  aspect-ratio: var(--vw) / var(--vh)
.lay
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  overflow: visible
.lip
  fill: #070d1c
// A machined keycap: dark plate, cyan edge, the letter lit (the tech-plate UI).
.cap
  fill: #1b2c52
  stroke: #4de8ff
  stroke-width: 3.5
  // The key to press: gold, "press this", as on the mouse.
  &.lit
    fill: #ffcd00
    stroke: #ffe98f
  stroke-linejoin: miter
  &.lit + .tick + .label
    fill: #070d1c
.tick
  fill: none
  stroke: #4de8ff
  stroke-width: 3
  &.lit
    stroke: #070d1c
.label
  font-family: var(--font-ui)
  font-size: 26px
  font-weight: 700
  fill: #a8f5ff
  text-anchor: middle
  &.small
    font-size: 22px
  &.key-big
    font-size: 34px
    &.small
      font-size: 27px
.spacebar
  fill: #4de8ff
.or
  stroke: #ffffff
  stroke-width: 5
  stroke-linecap: round
  filter: drop-shadow(0 2px 0 #141a33)
// Mouse. Only the button to press is coloured — solid yellow, never pulsing
// toward the white of the other one — and the wheel is a small grey slot.
.body
  fill: #1b2c52
  stroke: #4de8ff
  stroke-width: 4
.btn
  fill: transparent
.hot
  fill: #ffd84a
  stroke: #070d1c
  stroke-width: 3
  stroke-linejoin: round
// Under the lit button: the dark hole a pressed button sinks into.
.well
  fill: #141a33
.seam
  stroke: #4de8ff
  stroke-width: 3
.wheel
  fill: #a8f5ff
  stroke: #070d1c
  stroke-width: 2
.hot-dark
  fill: #f0ae22
  stroke: #070d1c
  stroke-width: 3
  stroke-linejoin: round
// The press: a navy ring out of the lit button's centre, inside its face.
.m-ripple
  fill: none
  stroke: #141a33
  stroke-width: 3
  opacity: 0
// A click: three marks off the lit button's outer corner.
.m-marks
  fill: none
  stroke: #ffffff
  stroke-width: 5
  stroke-linecap: round
  filter: drop-shadow(0 2px 0 #141a33)
.m-dark
  opacity: 0
// ── Every glyph's plain style is its pose AT REST, one that still reads: what
// reduced motion shows, and what is left when a weak device's five seconds are
// over (`use/hintRest.ts`). The keyframes set all of it while they run. ──
// One short press and release, on a 1.2 s beat (a parry card retimes it with
// --m-click-dur / --m-click-delay to land as its ring closes).
.m-click
  --m-beat: var(--m-click-dur, 1.2s) var(--m-click-delay, 0s)
  .m-press
    animation: m-click var(--m-beat) ease-in-out infinite
  .m-dark
    animation: m-click var(--m-beat) ease-in-out infinite, m-click-dark var(--m-beat) ease-in-out infinite
  .m-ripple
    transform: scale(0.9)
    opacity: 0.8
    animation: m-ripple-click var(--m-beat) ease-out infinite
  .m-marks
    animation: m-marks-click var(--m-beat) ease-out infinite
// Held: pressed at 12 %, down while the ring fills to 78 % and the glow
// builds, full to 84 %, let go by 90 %. At rest the button is down inside a
// ring standing three quarters round on its side, softly lit.
.m-hold
  --sweep: 2.4s
  .m-press
    transform: translateY(2.68%)
    animation: m-hold 2.4s ease-in-out infinite
  .m-dark
    opacity: 1
    animation: m-hold 2.4s ease-in-out infinite, m-hold-dark 2.4s ease-in-out infinite
  .m-ripple
    animation: m-ripple-hold 2.4s ease-out infinite
  .m-glow
    opacity: 0.45
    animation: m-glow 2.4s ease-in infinite
  .m-stand
    animation: m-away 2.4s linear infinite
// Dragging to look: the button stays down while the mouse sways.
.m-drag
  .m-press
    transform: translateY(2.68%)
  .m-dark
    opacity: 1
// Arrows (drag)
.arrow
  fill: none
  stroke: #ffffff
  stroke-width: 6
  stroke-linecap: round
  stroke-linejoin: round
  filter: drop-shadow(0 2px 0 #141a33)
  animation: arrow-nudge 1.2s ease-in-out infinite
  &.r
    animation-delay: -0.6s
// Joystick
.stick-base
  fill: rgba(255, 255, 255, 0.14)
.stick-rim
  fill: none
  stroke: rgba(255, 255, 255, 0.75)
  stroke-width: 4
  stroke-dasharray: 10 8
.stick-knob
  fill: #f4f7ff
  stroke: #141a33
  stroke-width: 4
.stick-shine
  fill: #ffffff
.knob
  animation: knob-circle 2.2s linear infinite
// ∞: a soft guide, and a bright streak that ends at the fingertip
.inf-halo, .inf-guide, .inf-streak
  fill: none
  stroke: #ffffff
  stroke-linecap: round
  stroke-linejoin: round
.inf-halo
  stroke-width: 16
  opacity: 0.14
.inf-guide
  stroke-width: 6
  opacity: 0.5
.inf-streak
  stroke-width: 8
.inf
  display: grid
  place-items: center
.inf-fit
  position: relative
  width: 100%
  aspect-ratio: 265 / 184
  svg, .inf-ride
    position: absolute
    inset: 0
    width: 100%
    height: 100%
    overflow: visible
// Their own layers: the streak's paint and the hand's ride leave the rest of
// the HUD alone.
.inf-lit, .inf-ride
  will-change: transform
.still .inf-lit, .still .inf-ride
  will-change: auto
// Hand
.hand-outline rect
  fill: #141a33
  stroke: #141a33
  stroke-width: 9
.hand-fill rect
  fill: #f4f7ff
.nail
  fill: #dfe7ff
// Motion
.sway
  animation: sway 1.4s ease-in-out infinite
.press
  transform-origin: 50% 46%
  animation: press 1.2s ease-in-out infinite
// A hold presses down while the ring fills, and lets go as it completes.
.hold-press
  transform-origin: 50% 46%
  animation: hold-press 1.6s ease-in-out infinite
.hold-ring
  --sweep: 1.6s
.ripple
  fill: none
  stroke: #ffffff
  stroke-width: 4
  transform: scale(1.7)
  opacity: 0.7
  animation: ripple 1.2s ease-out infinite
  &.late
    opacity: 0
    animation-delay: -0.6s
// Hold: a timer ring standing 3/4 full (static: it is what a still frame
// shows), with the fill sweeping round it in motion.
.hold-track, .hold-edge, .hold-arc, .hold-tick-edge, .hold-tick
  fill: none
  stroke-linecap: round
.hold-track
  stroke: #ffffff
  stroke-width: 5
  opacity: 0.3
.hold-edge
  stroke: #141a33
  stroke-width: 11
.hold-arc
  stroke: #7ff4ff
  stroke-width: 7
.hold-tick-edge
  stroke: #141a33
  stroke-width: 8
.hold-tick
  stroke: #f4f7ff
  stroke-width: 3.5
@keyframes m-click
  0%, 24%, 50%, 100%
    transform: translateY(0)
  30%, 42%
    transform: translateY(2.68%)
@keyframes m-click-dark
  0%, 24%, 50%, 100%
    opacity: 0
  30%, 42%
    opacity: 1
@keyframes m-ripple-click
  0%, 24%
    transform: scale(0.3)
    opacity: 0
  28%
    transform: scale(0.35)
    opacity: 1
  72%, 100%
    transform: scale(1.1)
    opacity: 0
@keyframes m-marks-click
  0%, 26%
    opacity: 0
  30%, 52%
    opacity: 1
  66%, 100%
    opacity: 0
@keyframes m-hold
  0%, 6%, 90%, 100%
    transform: translateY(0)
  12%, 84%
    transform: translateY(2.68%)
@keyframes m-hold-dark
  0%, 6%, 90%, 100%
    opacity: 0
  12%, 84%
    opacity: 1
@keyframes m-away
  from, to
    opacity: 0
@keyframes m-ripple-hold
  0%, 10%
    transform: scale(0.3)
    opacity: 0
  12%
    transform: scale(0.35)
    opacity: 1
  36%, 100%
    transform: scale(1.1)
    opacity: 0
@keyframes m-glow
  0%, 12%
    opacity: 0
  76%
    opacity: 0.55
  80%
    opacity: 0.95
  84%
    opacity: 0.8
  90%, 100%
    opacity: 0
@keyframes arrow-nudge
  50%
    opacity: 0.35
@keyframes knob-circle
  0%
    transform: translate(13.3%, 0)
  25%
    transform: translate(0, -13.3%)
  50%
    transform: translate(-13.3%, 0)
  75%
    transform: translate(0, 13.3%)
  100%
    transform: translate(13.3%, 0)
@keyframes sway
  0%, 100%
    transform: translateX(-11.4%)
  50%
    transform: translateX(11.4%)
@keyframes press
  0%, 100%
    transform: translateY(0) scale(1)
  40%
    transform: translateY(3.85%) scale(0.96)
// Pressed at 12 %, let go at 88 %: the clock of the ring that fills round it.
@keyframes hold-press
  0%, 88%, 100%
    transform: translateY(0) scale(1)
  12%, 78%
    transform: translateY(3.85%) scale(0.96)
@keyframes ripple
  from
    transform: scale(0.4)
    opacity: 0.9
  to
    transform: scale(2.2)
    opacity: 0
// Reduced motion: every glyph stands in its pose at rest (above). The ∞ rests
// by script: `rideInfinity` never starts.
@media (prefers-reduced-motion: reduce)
  .sway, .press, .hold-press, .knob, .ripple, .arrow
    animation: none
  // The mouse's press cycles are set under .m-click / .m-hold, which outrank
  // the flat rule above: still them at the same weight.
  .m-click, .m-hold
    .m-press, .m-dark, .m-ripple, .m-marks, .m-glow, .m-stand
      animation: none
</style>
