<template lang="pug">
  div.battle-hud
    AimReticle
    BattleLesson
    div.film(:class="{ out: quiet }")
      div.bars
        StatBar(icon="castle" :label="t('battle.castleHp')" :value="hud.castle01" :color="hud.color" :n="hud.castle")
        StatBar(icon="fort" :label="t('battle.fortHp')" :value="hud.fort01" color="#2f6cb8")
        div.shooters(v-if="hud.guns + hud.mages + hud.frost > 0")
          span.kind(v-if="hud.guns" role="img" :aria-label="t('battle.gunsLeft', { n: hud.guns })")
            GameIcon(name="cannon")
            | {{ hud.guns }}
          span.kind.mage(v-if="hud.mages" role="img" :aria-label="t('battle.magesLeft', { n: hud.mages })")
            GameIcon(name="mage")
            | {{ hud.mages }}
          span.kind.frost(v-if="hud.frost" role="img" :aria-label="t('battle.frostLeft', { n: hud.frost })")
            GameIcon(name="frost")
            | {{ hud.frost }}
      div.pips-wrap
        PipRow(v-if="hud.phase === 'enemy'" kind="guard" :left="hud.guard" :max="hud.guardMax" :refused-id="hud.refusedId" :label="t('battle.guard', { n: hud.guard })")
        PipRow(v-else-if="hud.phase === 'aim' || hud.phase === 'volley'" kind="balls" :left="hud.balls" :max="hud.ballsMax" :label="t('battle.balls', { n: hud.balls })")
        //- The one harpoon, and how long the weak tower can still be torn down.
        div.hook(v-else-if="hud.hook" aria-hidden="true")
          span.spear
            GameIcon(name="harpoon")
          span.rope
            span.well
              span.left(ref="hookEl")
    div.trigger(v-if="!desk" :class="{ out: quiet }")
      FireButton
    div.beast(v-if="hud.dragon > 0" :class="{ out: quiet || (hud.phase === 'dragon' && !hud.drawing), touch: !desk }")
      DragonButton
    //- How often one shot has gone back over the river; with a crown when never so often before.
    Transition(name="burst")
      div.rally(v-if="hud.rally > 0" :key="hud.rally" :class="{ big: record }" aria-hidden="true")
        GameIcon(v-if="record" name="crown")
        | ×{{ hud.rally }}
    div.top-right(@pointerdown="registerQaAdTap()")
      FHudButton(v-if="two" tone="gold" icon="duel" :aria-label="t('duel.title')" @click="flow.modal = 'duel'")
      FHudButton(v-if="ownMuteShown" tone="slate" :icon="gameMuted ? 'sound-off' : 'sound'" :aria-label="t(gameMuted ? 'hud.unmute' : 'hud.mute')" @click="toggleGameMute()")
        template(v-if="desk" #badge)
          KeyCap.kc(code="F2")
      FHudButton(tone="blue" icon="pause" :aria-label="t('ui.pause')" @click="$emit('pause')")
        template(v-if="desk" #badge)
          KeyCap.kc(code="KeyP")
    Transition(name="burst")
      div.burst(v-if="burstShown && (hud.phase === 'watch' || hud.phase === 'aim')" :key="hud.burstId" :class="{ big: hud.burst >= 18 }" aria-hidden="true") {{ percent }}
    GagBubble(v-if="gags.on")
    BattleBanner
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AimReticle from './AimReticle.vue'
import BattleBanner from './BattleBanner.vue'
import BattleLesson from './BattleLesson.vue'
import DragonButton from './DragonButton.vue'
import FireButton from './FireButton.vue'
import GagBubble from './GagBubble.vue'
import PipRow from './PipRow.vue'
import StatBar from './StatBar.vue'
import FHudButton from '@/components/atoms/FHudButton.vue'
import KeyCap from '@/components/hud/KeyCap.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import { hud, link } from '@/game/battle/hud'
import { gags } from '@/game/battle/gags'
import { canDuel } from '@/game/duel/state'
import { flow } from '@/game/flow'
import { device } from '@/game/battle/input'
import { gameMuted, ownMuteShown, toggleGameMute } from '@/use/useGameMute'
import { registerQaAdTap } from '@/use/useQaAdTrigger'
import { bcp47For } from '@/i18n/localeTag'

/** The battle's interface. During the camera's flights only the bars stay, and
 *  at the start and the end not even they. */
defineEmits<{ pause: [] }>()
const { t, locale } = useI18n()
const desk = computed(() => device.value === 'mouse')
/** A friend beside you: castle against castle, on one keyboard. */
const two = canDuel()
const quiet = computed(() => hud.phase === 'none' || hud.phase === 'intro' || hud.phase === 'won' || hud.phase === 'lost' || hud.phase === 'over')

const hookEl = ref<HTMLElement | null>(null)
watch(hookEl, (el) => { link.hookEl = el })

const record = computed(() => hud.rallyBest > 0 && hud.rally > hud.rallyBest)

const percent = computed(() => new Intl.NumberFormat(bcp47For(String(locale.value)), { style: 'percent', numberingSystem: 'latn' }).format(-hud.burst / 100))
const burstShown = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => hud.burstId, () => {
  if (hud.burst < 1) return
  burstShown.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { burstShown.value = false }, 1500)
})
onUnmounted(() => { clearTimeout(timer); link.hookEl = null })
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.battle-hud
  position: absolute
  inset: 0
  pointer-events: none
  --m: clamp(8px, 2.2vmin, 18px)
.film
  transition: opacity 0.3s
  &.out
    opacity: 0
.bars
  position: absolute
  left: calc(var(--safe-left) + var(--m))
  top: calc(env(safe-area-inset-top, 0px) + var(--m))
  display: flex
  flex-direction: column
  gap: clamp(2px, 0.6vmin, 5px)
.shooters
  display: flex
  gap: 5px
.kind
  display: inline-flex
  align-items: center
  gap: 0.25em
  padding: 0.24em 0.6em 0.24em 0.42em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), clamp(14px, 2.9vmin, 19px))
  line-height: 1.1
  +row
  .game-icon
    width: 1.7em
    height: 1.7em
.pips-wrap
  position: absolute
  left: 50%
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m))
  translate: -50% 0
.hook
  --h: clamp(13px, 2.8vmin, 20px)
  display: flex
  align-items: center
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.45))
.spear
  position: relative
  z-index: 1
  flex: none
  display: grid
  place-items: center
  width: clamp(48px, 11vmin, 76px)
  aspect-ratio: 1
  +medal('navy')
  .game-icon
    width: 74%
    height: 74%
.rope
  position: relative
  width: clamp(130px, 34vmin, 250px)
  height: calc(var(--h) * 1.514)
  margin-left: -10px
  +bar(calc(var(--h) * 1.514))
.well
  position: absolute
  inset: calc(var(--h) * 0.257) calc(var(--h) * 0.3)
  overflow: hidden
  +well-cut(calc(var(--h) * 0.36))
.left
  position: absolute
  inset: 0
  transform-origin: left
  background: facets(#35c4e8)
.beast
  position: absolute
  left: calc(var(--safe-left) + var(--m))
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m))
  transition: opacity 0.3s
  &.out
    visibility: hidden
    opacity: 0
  // Upright: over the row of cannonballs, level with the trigger.
  @media (orientation: portrait)
    bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m) + clamp(52px, 13vmin, 90px))
.trigger
  position: absolute
  right: calc(env(safe-area-inset-right, 0px) + var(--m))
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m))
  transition: opacity 0.3s
  &.out
    visibility: hidden
    opacity: 0
  // Upright: over the row of cannonballs, where the thumb is.
  @media (orientation: portrait)
    bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m) + clamp(52px, 13vmin, 90px))
.top-right
  position: absolute
  right: calc(env(safe-area-inset-right, 0px) + var(--m))
  top: calc(env(safe-area-inset-top, 0px) + var(--m))
  display: flex
  gap: clamp(6px, 1.4vmin, 10px)
.kc
  font-size: clamp(9px, 1.9vmin, 12px)
.rally
  position: absolute
  left: 50%
  top: 13%
  translate: -50% 0
  rotate: -4deg
  display: flex
  align-items: center
  gap: 0.2em
  padding: 0.16em 0.9em 0.2em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: clamp(34px, 10vmin, 80px)
  line-height: 1.1
  +plate('red', 1.5em)
  +on-gold
  &.big
    +swap('btn-gold')
  // Upright: under the counters.
  @media (orientation: portrait)
    top: 23%
  .game-icon
    width: 1em
    height: 1em
// What the volley broke, on an enamel plate: blue, and gold for a great one.
.burst
  position: absolute
  left: 50%
  top: 24%
  translate: -50% 0
  rotate: -4deg
  padding: 0.2em 0.95em 0.24em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: clamp(32px, 9vmin, 72px)
  line-height: 1.1
  +plate('blue', 1.5em)
  +on-gold
  &.big
    font-size: clamp(42px, 12vmin, 96px)
    +swap('btn-gold')
.burst-enter-active
  transition: transform 0.28s cubic-bezier(0.2, 1.9, 0.4, 1), opacity 0.1s
.burst-leave-active
  transition: transform 0.3s ease-in, opacity 0.3s
.burst-enter-from
  transform: scale(0.3)
  opacity: 0
.burst-leave-to
  transform: translateY(-40%)
  opacity: 0
@media (prefers-reduced-motion: reduce)
  .burst-enter-from, .burst-leave-to
    transform: none
</style>
