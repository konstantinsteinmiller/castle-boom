<template lang="pug">
  div.duel-hud
    AimReticle
    div.top(dir="ltr" :class="{ out: over }")
      div.side.blue(:class="{ on: duel.turn === 0 }")
        StatBar(icon="player-blue" :label="t('duel.blue')" :value="duel.hp[0]" color="#3f86e0" :n="duel.wins[0]")
      //- Seconds to aim: big and red for the last five.
      div.clock(:class="{ late, idle: hud.phase !== 'aim' }" role="timer" :aria-label="`${duel.seconds}`")
        b {{ duel.seconds }}
      div.side.red(:class="{ on: duel.turn === 1 }")
        StatBar.mirror(icon="player-red" :label="t('duel.red')" :value="duel.hp[1]" color="#e2483e" :n="duel.wins[1]")
    div.hands(dir="ltr" :class="{ out: quiet }")
      div.hand(v-for="s in SIDES" :key="s" :class="[s ? 'red' : 'blue', { fires: duel.turn === s, refused: refused && duel.turn !== s, spent: duel.turn !== s && !duel.stops }]")
        GameIcon.role(:name="duel.turn === s ? 'cannon' : 'stopped'")
        DuelKeys(:side="s" :aim="duel.turn === s")
        span.stops(v-if="duel.turn !== s" role="img" :aria-label="t('duel.stops', { n: duel.stops })")
          GameIcon(v-for="n in duel.stopsMax" :key="n" name="ball" :class="{ gone: n > duel.stops }")
    div.pips-wrap(v-if="hud.phase === 'aim' || hud.phase === 'volley'")
      PipRow(kind="balls" :left="hud.balls" :max="hud.ballsMax" :label="t('battle.balls', { n: hud.balls })")
    div.top-right(@pointerdown="registerQaAdTap()")
      FHudButton(v-if="ownMuteShown" tone="slate" :icon="gameMuted ? 'sound-off' : 'sound'" :aria-label="t(gameMuted ? 'hud.unmute' : 'hud.mute')" @click="toggleGameMute()")
      FHudButton(tone="blue" icon="pause" :aria-label="t('ui.pause')" @click="$emit('pause')")
        template(#badge)
          KeyCap.kc(code="KeyP")
    Transition(name="burst")
      div.burst(v-if="burstShown" :key="hud.burstId" :class="{ big: hud.burst >= 18 }" aria-hidden="true") {{ percent }}
    BattleBanner
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AimReticle from './AimReticle.vue'
import BattleBanner from './BattleBanner.vue'
import PipRow from './PipRow.vue'
import StatBar from './StatBar.vue'
import FHudButton from '@/components/atoms/FHudButton.vue'
import DuelKeys from '@/components/hud/DuelKeys.vue'
import KeyCap from '@/components/hud/KeyCap.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import { hud } from '@/game/battle/hud'
import { duel, type Side } from '@/game/duel/state'
import { gameMuted, ownMuteShown, toggleGameMute } from '@/use/useGameMute'
import { registerQaAdTap } from '@/use/useQaAdTrigger'
import { bcp47For } from '@/i18n/localeTag'

/** Two players: both castles at the top, and in the corners whose keys do what right now. */
defineEmits<{ pause: [] }>()
const { t, locale } = useI18n()
const SIDES: readonly Side[] = [0, 1]
const over = computed(() => hud.phase === 'won' || hud.phase === 'over' || hud.phase === 'none')
const quiet = computed(() => over.value || hud.phase === 'intro')
const late = computed(() => hud.phase === 'aim' && duel.seconds <= 5)

const refused = ref(false)
const burstShown = ref(false)
let noTimer: ReturnType<typeof setTimeout> | undefined, timer: ReturnType<typeof setTimeout> | undefined
watch(() => duel.refusedId, (n) => {
  refused.value = false
  clearTimeout(noTimer)
  if (!n) return
  requestAnimationFrame(() => { refused.value = true; noTimer = setTimeout(() => { refused.value = false }, 420) })
})
const percent = computed(() => new Intl.NumberFormat(bcp47For(String(locale.value)), { style: 'percent', numberingSystem: 'latn' }).format(-hud.burst / 100))
watch(() => hud.burstId, () => {
  clearTimeout(timer)
  burstShown.value = hud.burst >= 1 && !duel.sign.startsWith('won')
  timer = setTimeout(() => { burstShown.value = false }, 500)
})
onUnmounted(() => { clearTimeout(noTimer); clearTimeout(timer) })
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.duel-hud
  position: absolute
  inset: 0
  pointer-events: none
  --m: clamp(8px, 2.2vmin, 18px)
  font-family: var(--font-ui)
.top, .hands
  transition: opacity 0.3s
  &.out
    opacity: 0
.top
  position: absolute
  left: 50%
  top: calc(env(safe-area-inset-top, 0px) + var(--m))
  translate: -50% 0
  display: flex
  align-items: center
  gap: clamp(6px, 1.4vmin, 12px)
  // (Both bars and the clock fit beside each other in a narrow window too.)
  :deep(.stat-bar)
    width: min(clamp(158px, 44vmin, 310px), calc((92vw - 2 * var(--m) - clamp(64px, 16vmin, 106px)) / 2))
.side
  transition: scale 0.25s cubic-bezier(0.2, 1.6, 0.4, 1)
  &.on
    scale: 1.08
// Red's stands the other way round: the helmets look at each other.
.mirror
  flex-direction: row-reverse
  :deep(.track)
    margin-inline: 0 calc(var(--badge) * -0.22)
  :deep(.fill), :deep(.lost)
    transform-origin: right
  :deep(.num)
    right: auto
    left: -6%
.clock
  display: grid
  place-items: center
  width: clamp(52px, 12vmin, 82px)
  aspect-ratio: 1
  font-weight: 700
  font-size: clamp(22px, 5.4vmin, 38px)
  line-height: 1
  +medal('navy')
  +cream
  transition: opacity 0.2s
  &.idle
    opacity: 0.45
  &.late
    color: #ffd9a0
    animation: late 1s ease-in-out infinite
  b
    font-variant-numeric: tabular-nums
.hand
  position: absolute
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m))
  display: flex
  align-items: center
  gap: clamp(7px, 1.6vmin, 13px)
  padding: clamp(8px, 1.9vmin, 15px) clamp(13px, 2.8vmin, 22px)
  font-size: clamp(13px, 2.9vmin, 20px)
  +tag('blue', 0.7em)
  transition: scale 0.25s cubic-bezier(0.2, 1.6, 0.4, 1)
  &.blue
    left: calc(var(--safe-left) + var(--m))
    transform-origin: left bottom
  &.red
    right: calc(env(safe-area-inset-right, 0px) + var(--m))
    transform-origin: right bottom
    flex-direction: row-reverse
    +swap('sq-red')
  &:not(.fires)
    scale: 0.86
  &.spent
    opacity: 0.55
  &.refused
    animation: no 0.4s ease-out
.role
  width: 2.5em
  height: 2.5em
.stops
  display: flex
  .game-icon
    width: 1.5em
    height: 1.5em
    transition: opacity 0.2s, scale 0.2s
  .gone
    opacity: 0.25
    scale: 0.7
.pips-wrap
  position: absolute
  left: 50%
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m))
  translate: -50% 0
// A narrow window: the balls stand over the two players' keys.
@media (max-aspect-ratio: 5/4)
  .pips-wrap
    bottom: calc(env(safe-area-inset-bottom, 0px) + var(--m) + clamp(70px, 17vmin, 120px))
  .top
    top: calc(env(safe-area-inset-top, 0px) + var(--m) + 62px)
.top-right
  position: absolute
  right: calc(env(safe-area-inset-right, 0px) + var(--m))
  top: calc(env(safe-area-inset-top, 0px) + var(--m))
  display: flex
  gap: clamp(6px, 1.4vmin, 10px)
.kc
  font-size: clamp(9px, 1.9vmin, 12px)
.burst
  position: absolute
  left: 50%
  top: 36%
  translate: -50% 0
  rotate: -4deg
  padding: 0.2em 0.95em 0.24em
  font-weight: 700
  font-size: clamp(32px, 9vmin, 72px)
  line-height: 1.1
  +plate('blue', 1.5em)
  +on-gold
  &.big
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
@keyframes late
  50%
    scale: 1.16
@keyframes no
  20%, 60%
    translate: -7px 0
  40%, 80%
    translate: 7px 0
@media (prefers-reduced-motion: reduce)
  .clock.late, .hand.refused
    animation: none
</style>
