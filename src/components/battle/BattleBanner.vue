<template lang="pug">
  div.bb-root(ref="root" role="status" aria-live="polite" aria-atomic="true")
    div.bb-probe(ref="probe" aria-hidden="true")
    Transition(:name="calm ? 'bb-calm' : 'bb'")
      div.bb-sign(v-if="kind" :key="kind + hud.castle + duel.sign" :class="[kind, { caseless, low, crowd: hud.crowd }]" :style="{ fontSize: `${size}px` }")
        div.bb-plate
          GameIcon.bb-icon(v-if="kind !== 'incoming'" :name="side >= 0 ? (side ? 'player-red' : 'player-blue') : kind === 'won' ? 'crown' : kind === 'castle' ? 'castle' : kind === 'grown' ? 'dragon' : 'flag'")
          span.bb-text(:lang="lang" :dir="dir" :data-t="text") {{ text }}
    span.bb-measure(ref="measure" :class="{ caseless }" :lang="lang" :dir="dir" :style="{ fontSize: `${BANNER_REF_SIZE}px` }" aria-hidden="true") {{ text }}
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import { hud } from '@/game/battle/hud'
import { gags } from '@/game/battle/gags'
import { duel } from '@/game/duel/state'
import { BANNER_REF_SIZE, fitBannerFontSize } from '@/components/hud/bannerFit'

/**
 * The battle's signs, each a tilted plate of the painted kit: the castle's number as it
 * comes into view, that the dragon has grown, "Incoming!" as the enemy lights his fuses, and the end.
 * One line in every language on every screen: the words are measured, and the
 * size follows (`bannerFit.ts`).
 */
type Kind = '' | 'castle' | 'grown' | 'incoming' | 'won' | 'lost' | 'blue' | 'red'
const { t, locale } = useI18n({ useScope: 'global' })
/** Scripts without capitals fill more of their em, so they are set smaller. */
const CASELESS = new Set(['ja', 'zh', 'zh-TW', 'ko', 'th', 'hi', 'ar'])
const MAX: Record<Exclude<Kind, ''>, number> = { castle: 62, grown: 58, incoming: 54, won: 88, lost: 80, blue: 72, red: 72 }
/** "Incoming!" leaves the picture to the shots soon. */
const INCOMING_MS = 1300

const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
/** A new day's step is told once, as our first turn begins. */
const GROWN_MS = 2400
const incoming = ref(false)
const grown = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => hud.phase, (p) => {
  clearTimeout(timer)
  incoming.value = p === 'enemy'
  grown.value = p === 'aim' && hud.grown
  if (grown.value) { hud.grown = false; timer = setTimeout(() => { grown.value = false }, GROWN_MS) }
  if (incoming.value) timer = setTimeout(() => { incoming.value = false }, INCOMING_MS)
})
/** With two players: whose turn, and who has won (0: Blue, 1: Red). */
const side = computed(() => duel.sign ? Number(duel.sign.slice(-1)) : -1)
const kind = computed<Kind>(() => duel.on ? (side.value < 0 ? '' : side.value ? 'red' : 'blue') : hud.hatching ? '' : hud.ended ? hud.ended : hud.phase === 'intro' ? 'castle' : incoming.value ? 'incoming' : grown.value ? 'grown' : '')
const SIGNS = { turn0: 'duel.turnBlue', turn1: 'duel.turnRed', won0: 'duel.winBlue', won1: 'duel.winRed' } as const
const text = computed(() => duel.sign ? t(SIGNS[duel.sign]) : kind.value ? t(`battle.${kind.value}`, { n: hud.castle }) : '')
/** Below the speech bubbles, and below the soldiers and their flag. */
const low = computed(() => duel.on ? hud.crowd && duel.sign.startsWith('won') : kind.value === 'won' ? gags.on || hud.crowd : kind.value === 'castle' && gags.on)
const lang = computed(() => String(locale.value))
const caseless = computed(() => CASELESS.has(lang.value))
const dir = computed(() => lang.value === 'ar' ? 'rtl' : 'ltr')

const root = ref<HTMLElement | null>(null)
const probe = ref<HTMLElement | null>(null)
const measure = ref<HTMLElement | null>(null)
const size = ref(40)
const px = (v: string): number => Number.parseFloat(v) || 0
const fit = (): void => {
  if (!kind.value || !probe.value) return
  const cs = getComputedStyle(probe.value)
  // The plate's pointed ends, its icon and the tilt need their share of the width.
  size.value = fitBannerFontSize({
    measuredWidth: (measure.value?.getBoundingClientRect().width ?? 0) + BANNER_REF_SIZE * (kind.value === 'incoming' ? 3.1 : 4.6),
    refSize: BANNER_REF_SIZE,
    viewportWidth: root.value?.clientWidth || window.innerWidth,
    viewportHeight: root.value?.clientHeight || window.innerHeight,
    insets: { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) },
    // (A low sign keeps to the lowest quarter: a phone held sideways has little room under the figures.)
    designMax: Math.min(MAX[kind.value], low.value ? 0.09 * (root.value?.clientHeight || window.innerHeight) : Infinity) * (caseless.value ? 0.86 : 1)
  })
}
watch([kind, text, low], fit, { flush: 'post', immediate: true })
onMounted(() => {
  fit()
  window.addEventListener('resize', fit)
  document.fonts?.addEventListener?.('loadingdone', fit)
})
onUnmounted(() => {
  clearTimeout(timer)
  window.removeEventListener('resize', fit)
  document.fonts?.removeEventListener?.('loadingdone', fit)
})
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.bb-root
  position: absolute
  inset: 0
  z-index: 5
  display: grid
  justify-items: center
  align-items: start
  pointer-events: none
  overflow: hidden
.bb-probe
  position: absolute
  visibility: hidden
  padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) var(--safe-left)
.bb-sign
  grid-area: 1 / 1
  margin-top: 20vh
  rotate: -3deg
  // (Below the king and our gunner: their speech bubbles are above them.)
  &.castle.low, &.won.low, &.blue.low, &.red.low
    margin-top: min(74vh, 100vh - 2.9em - env(safe-area-inset-bottom, 0px))
    &.crowd
      margin-top: min(83vh, 100vh - 2.9em - env(safe-area-inset-bottom, 0px))
  // (The castles' bars and the clock are above it.)
  &.blue, &.red
    margin-top: max(20vh, 7.5rem)
  &.incoming
    margin-top: 17vh
    rotate: 2deg
.bb-plate
  display: flex
  align-items: center
  gap: 0.25em
  min-height: 2em
  padding: 0.2em 1.35em 0.26em
  +title('blue', 2em)
  .incoming &, .lost &, .red &
    +swap('title-red')
.bb-plate .bb-icon
  width: 1.35em
  height: 1.35em
  margin-block: -0.15em
%bb-type
  font-family: var(--font-ui)
  font-weight: 700
  font-synthesis: none
  white-space: nowrap
  line-height: 1.25
.bb-text
  @extend %bb-type
  +on-gold
  .won &
    color: var(--ui-gold-hi)
.bb-measure
  @extend %bb-type
  position: absolute
  visibility: hidden
  width: max-content
.bb-enter-active
  transition: transform 0.34s cubic-bezier(0.2, 1.7, 0.4, 1), opacity 0.12s
.bb-leave-active
  transition: transform 0.22s ease-in, opacity 0.22s
.bb-enter-from
  transform: scale(1.7)
  opacity: 0
.bb-leave-to
  transform: translateY(-0.6em)
  opacity: 0
.bb-calm-enter-active, .bb-calm-leave-active
  transition: opacity 0.25s
.bb-calm-enter-from, .bb-calm-leave-to
  opacity: 0
</style>
