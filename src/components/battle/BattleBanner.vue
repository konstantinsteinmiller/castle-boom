<template lang="pug">
  div.bb-root(ref="root" role="status" aria-live="polite" aria-atomic="true")
    div.bb-probe(ref="probe" aria-hidden="true")
    Transition(:name="calm ? 'bb-calm' : 'bb'")
      div.bb-sign(v-if="kind" :key="kind + hud.castle" :class="[kind, { caseless, low: gags.on }]" :style="{ fontSize: `${size}px` }")
        div.bb-plate
          GameIcon.bb-icon(v-if="kind !== 'incoming'" :name="kind === 'won' ? 'crown' : kind === 'castle' ? 'castle' : 'flag'")
          span.bb-text(:lang="lang" :dir="dir" :data-t="text") {{ text }}
    span.bb-measure(ref="measure" :class="{ caseless }" :lang="lang" :dir="dir" :style="{ fontSize: `${BANNER_REF_SIZE}px` }" aria-hidden="true") {{ text }}
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import { hud } from '@/game/battle/hud'
import { gags } from '@/game/battle/gags'
import { BANNER_REF_SIZE, fitBannerFontSize } from '@/components/hud/bannerFit'

/**
 * The battle's signs, each a tilted plate of the painted kit: the castle's number as it
 * comes into view, "Incoming!" as the enemy lights his fuses, and the end.
 * One line in every language on every screen: the words are measured, and the
 * size follows (`bannerFit.ts`).
 */
type Kind = '' | 'castle' | 'incoming' | 'won' | 'lost'
const { t, locale } = useI18n({ useScope: 'global' })
/** Scripts without capitals fill more of their em, so they are set smaller. */
const CASELESS = new Set(['ja', 'zh', 'zh-TW', 'ko', 'th', 'hi', 'ar'])
const MAX: Record<Exclude<Kind, ''>, number> = { castle: 62, incoming: 54, won: 88, lost: 80 }
/** "Incoming!" leaves the picture to the shots soon. */
const INCOMING_MS = 1300

const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const incoming = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => hud.phase, (p) => {
  clearTimeout(timer)
  incoming.value = p === 'enemy'
  if (incoming.value) timer = setTimeout(() => { incoming.value = false }, INCOMING_MS)
})
const kind = computed<Kind>(() => hud.ended ? hud.ended : hud.phase === 'intro' ? 'castle' : incoming.value ? 'incoming' : '')
const text = computed(() => kind.value ? t(`battle.${kind.value}`, { n: hud.castle }) : '')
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
    designMax: Math.min(MAX[kind.value], gags.on && (kind.value === 'castle' || kind.value === 'won') ? 0.09 * (root.value?.clientHeight || window.innerHeight) : Infinity) * (caseless.value ? 0.86 : 1)
  })
}
watch([kind, text], fit, { flush: 'post', immediate: true })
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
  &.castle.low, &.won.low
    margin-top: min(74vh, 100vh - 2.9em - env(safe-area-inset-bottom, 0px))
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
  .incoming &, .lost &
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
