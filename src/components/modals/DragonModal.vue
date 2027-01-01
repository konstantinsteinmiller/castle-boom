<template lang="pug">
  FModal.dragon-modal(:model-value="open" :title="t('dragon.title')" tone="red" @update:model-value="close")
    div.den
      div.him
        button.window(type="button" :aria-label="stageName(stageOf(shown))" @click="poke")
          canvas(ref="canvas")
          span.day(:class="{ later: shown !== step }")
            span {{ stageName(stageOf(shown)) }}
            b(dir="auto") {{ t('dragon.step', { n: shown, max: ELDER }) }}
        //- His twenty steps, and the stages on the way: a finger on one shows him as he will be.
        div.way(dir="ltr")
          div.track(role="img" :aria-label="t('dragon.step', { n: step, max: ELDER })")
            span.well
              span.come(:style="{ width: `${at(step)}%` }")
          button.stage(
            v-for="s in STAGES" :key="s.id" type="button" :class="{ come: step >= s.from, on: stageOf(shown) === s.id }" :style="{ left: `${at(s.from)}%` }"
            :aria-label="`${stageName(s.id)}: ${t('dragon.step', { n: s.from, max: ELDER })}`" :aria-pressed="stageOf(shown) === s.id" @click="look(s)"
          ) {{ s.from }}
      div.words
        section.how
          p {{ t('dragon.how', { grown: GROWN, max: ELDER }) }}
          p.next
            GameIcon(:name="step >= ELDER ? 'crown' : 'egg'")
            span {{ t(step >= ELDER ? 'dragon.oldest' : 'dragon.next') }}
        div.stats
          div.stat
            GameIcon(name="dragonfire")
            span.k {{ t('dragon.reach') }}
            span.v(dir="auto") {{ t('dragon.metres', { n: breathAt(shown) }) }}
          div.stat
            GameIcon(name="blast")
            span.k {{ t('dragon.heat') }}
            span.v(dir="ltr") {{ pct(heatAt(shown, d)) }}
          p.fire {{ t('dragon.fire') }}
        section.food
          h3
            span {{ t('dragon.feed') }}
            span.meals(:class="{ none: !d.meals }" :aria-label="t('dragon.meals', { n: d.meals })") {{ d.meals }}
          p.hint(v-if="!d.meals") {{ t('dragon.empty') }}
          button.meat(
            v-for="f in FOODS" :key="f" type="button" :class="[f, { made: made.food === f, ate: ate === f, no: refused === f }]" :aria-disabled="!d.meals"
            :aria-label="`${t(`dragon.foods.${f}.name`)}: ${t(`dragon.foods.${f}.desc`)}`" @click="give(f)"
          )
            GameIcon.dish(:name="`meat-${f}`")
            span.about
              b {{ t(`dragon.foods.${f}.name`) }}
              span {{ t(`dragon.foods.${f}.desc`) }}
              span.bites(aria-hidden="true" dir="ltr")
                i(v-for="n in FULL_OF" :key="n" :class="{ on: n <= d.ate[f] }")
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import type { Portrait } from '@/game/battle/dragon/portrait'
import { ELDER, FOODS, FULL_OF, GROWN, STAGES, breathAt, heatAt, madeOf, stageOf, type Food, type StageId } from '@/game/data/dragon'
import { sfx } from '@/game/audio/sfx'
import { deviceTier } from '@/game/engine/sceneTier'
import { loadDragonPortrait } from '@/game/lazy'
import { dragonSeen, dragonStep, feedDragon, profile } from '@/game/state/profile'
import { haptic } from '@/use/useHaptics'
import { bcp47For } from '@/i18n/localeTag'

/** The dragon at home: alive in his window, how he grows, what he can do, what he eats. */
const open = defineModel<boolean>({ required: true })
const { t, locale } = useI18n()
const d = computed(() => profile.dragon)
const step = computed(() => dragonStep())
const made = computed(() => madeOf(d.value))
const shown = ref(1)
const stageName = (id: StageId): string => t(`dragon.stages.${id}`)
/** Where a step lies on the way (%): the stages stand evenly, the days between them share the room. */
const at = (n: number): number => {
  const k = STAGES.findIndex((s, i) => n >= s.from && n < (STAGES[i + 1]?.from ?? Infinity)), a = STAGES[k]!, b = STAGES[k + 1]
  return (k + (b ? (n - a.from) / (b.from - a.from) : 0)) / (STAGES.length - 1) * 100
}
const pct = (v: number): string => new Intl.NumberFormat(bcp47For(String(locale.value)), { style: 'percent', numberingSystem: 'latn' }).format(v)

const canvas = ref<HTMLCanvasElement | null>(null)
let portrait: Portrait | null = null, news: ReturnType<typeof setTimeout> | undefined
const show = (): void => portrait?.show(shown.value, d.value.ate)
watch([shown, () => ({ ...d.value.ate })], show)
/** His own stage is he himself, as he is today. */
const look = (s: { id: StageId; from: number }): void => { shown.value = stageOf(step.value) === s.id ? step.value : s.from; sfx('uiClick') }

const shut = (): void => { clearTimeout(news); portrait?.dispose(); portrait = null }
const close = (): void => { open.value = false }
watch(open, async (o) => {
  shut()
  if (!o) return
  // He has grown since the player last looked: they see it happen.
  const before = profile.dragon.seen
  shown.value = before > 0 && before < step.value ? before : step.value
  dragonSeen()
  const { openPortrait } = await loadDragonPortrait()
  await nextTick()
  if (!open.value || !canvas.value || portrait) return
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const p = await openPortrait(canvas.value, { lean: deviceTier() === 'weak', calm }).catch(() => null)
  if (!p) return
  if (!open.value) { p.dispose(); return }
  portrait = p
  show()
  if (shown.value !== step.value) news = setTimeout(() => { shown.value = step.value; p.poke(); sfx('dragonRoar') }, 900)
}, { immediate: true })
onUnmounted(() => { shut(); clearTimeout(timer) })
const poke = (): void => { portrait?.poke(); sfx(step.value < 5 ? 'dragonPeep' : 'dragonRoar') }

const ate = ref<Food | ''>(''), refused = ref<Food | ''>('')
let timer: ReturnType<typeof setTimeout> | undefined
const give = (f: Food): void => {
  ate.value = refused.value = ''
  clearTimeout(timer)
  const ok = feedDragon(f)
  requestAnimationFrame(() => { (ok ? ate : refused).value = f; timer = setTimeout(() => { ate.value = refused.value = '' }, 450) })
  if (!ok) { sfx('denied'); return }
  shown.value = step.value
  portrait?.eat()
  sfx('dragonPeep')
  haptic('tick')
}
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.den
  display: grid
  gap: 10px
  color: var(--ui-text)
  font-family: var(--font-ui)
  text-align: start
.him
  min-width: 0
.window
  position: relative
  display: block
  width: 100%
  height: clamp(160px, 28vh, 260px)
  padding: 0
  cursor: pointer
  +panel
  &:focus-visible
    +focus
  canvas
    position: absolute
    inset: 9px
    width: calc(100% - 18px)
    height: calc(100% - 18px)
.day
  position: absolute
  left: 50%
  bottom: 8px
  translate: -50% 0
  display: flex
  align-items: baseline
  gap: 0.6em
  padding: 0.24em 0.9em 0.3em
  white-space: nowrap
  font-size: max(var(--type-min), clamp(13px, 2.8vmin, 17px))
  line-height: 1.15
  +tag('navy', 0.5em)
  +cream
  b
    color: var(--ui-gold-hi)
  &.later
    +swap('sq-purple')
// ── The way: twenty steps ──
.way
  position: relative
  height: 44px
  margin: 6px 26px 0
.track
  position: absolute
  inset: 11px -14px auto
  height: 22px
  +bar(22px)
.well
  position: absolute
  inset: 3.7px 5px
  overflow: hidden
  +well-cut(5px)
.come
  display: block
  height: 100%
  background: facets(#efb02c)
.stage
  position: absolute
  top: 2px
  width: 40px
  height: 40px
  translate: -50% 0
  padding: 0
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), 15px)
  line-height: 1
  cursor: pointer
  +square('sq-off')
  +cream
  &.come
    +swap('sq-gold')
    background: none
    +on-gold
  &.on
    +swap('sq-red')
    scale: 1.12
    z-index: 1
  &:focus-visible
    +focus
// ── Words ──
.words
  display: grid
  gap: 8px
  align-content: start
  min-width: 0
p
  margin: 0
.how
  padding: 11px 14px
  font-size: max(var(--type-min), clamp(13px, 2.6vmin, 15px))
  line-height: 1.3
  +card
.next
  display: flex
  align-items: center
  gap: 0.4em
  margin-top: 6px
  font-weight: 700
  color: var(--ui-on-good)
  .game-icon
    flex: none
    width: 1.8em
    height: 1.8em
.stats
  display: grid
  grid-template-columns: 1fr 1fr
  gap: 6px
.stat
  display: grid
  grid-template-columns: auto 1fr
  align-items: center
  column-gap: 8px
  padding: 7px 11px
  +row
  .game-icon
    grid-row: 1 / 3
    width: 34px
    height: 34px
.k
  font-size: max(var(--type-min), clamp(11px, 2.3vmin, 13px))
  line-height: 1.15
  color: var(--ui-on-soft)
.v
  font-weight: 700
  font-size: max(var(--type-min), clamp(15px, 3.1vmin, 19px))
  line-height: 1.1
.fire
  grid-column: 1 / -1
  padding: 0 4px
  font-size: max(var(--type-min), clamp(12px, 2.4vmin, 14px))
  line-height: 1.25
.food
  display: grid
  gap: 5px
h3
  display: flex
  align-items: center
  gap: 0.5em
  margin: 2px 4px 0
  font-weight: 700
  font-size: max(var(--type-min), clamp(15px, 3.1vmin, 19px))
  +cream
.meals
  min-width: 1.7em
  padding: 0.1em 0.5em 0.14em
  text-align: center
  line-height: 1.2
  +tag('green', 0.45em)
  +cream
  &.none
    +swap('sq-off')
.hint
  margin: 0 4px
  font-size: max(var(--type-min), clamp(12px, 2.4vmin, 14px))
  color: var(--ui-dim)
.meat
  display: grid
  grid-template-columns: auto 1fr
  align-items: center
  gap: 9px
  min-height: var(--tap)
  padding: 7px 12px
  text-align: start
  font-family: var(--font-ui)
  cursor: pointer
  +row
  &[aria-disabled='true']
    .dish
      filter: saturate(0.45)
  &:hover:not([aria-disabled='true'])
    filter: brightness(1.04)
  &:active
    transform: translateY(2px)
  &:focus-visible
    +focus
  &.ate
    animation: eaten 0.4s cubic-bezier(0.2, 1.8, 0.4, 1)
  &.no
    animation: meat-no 0.4s ease-out
.dish
  width: 44px
  height: 44px
.about
  display: grid
  min-width: 0
  font-size: max(var(--type-min), clamp(12px, 2.4vmin, 14px))
  line-height: 1.2
  color: var(--ui-on-soft)
  b
    color: var(--ui-on)
    font-size: 1.12em
.bites
  display: flex
  gap: 3px
  margin-top: 3px
  i
    width: 16px
    height: 7px
    border-radius: 2px
    background: rgba(42, 26, 16, 0.2)
    &.on
      background: #b9720f
  .ice & i.on
    background: #1f7fc4
  .iron & i.on
    background: #59627a
@media (min-width: 640px)
  .den
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr)
    gap: 14px
  .window
    height: clamp(190px, 50vh, 360px)
@media (min-width: 640px) and (max-height: 460px)
  .window
    height: calc(100vh / var(--ui-scale, 1) - 210px)
    min-height: 130px
@keyframes eaten
  40%
    transform: scale(1.04)
@keyframes meat-no
  20%, 60%
    translate: -6px 0
  40%, 80%
    translate: 6px 0
@media (prefers-reduced-motion: reduce)
  .meat.ate, .meat.no
    animation: none
</style>

<style lang="sass">
.f-modal.dragon-modal .f-modal__container
  max-width: min(54rem, 96vw)
</style>
