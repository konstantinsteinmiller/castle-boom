<template lang="pug">
  Transition(name="chip")
    div.chip-gain(
      v-if="chipGain.n > 0 && hud.phase === 'play'"
      :class="{ touch: hud.device !== 'mouse' }"
      role="status"
    )
      span.cg-ico(:key="chipGain.id")
        GameIcon(name="chip")
      span.cg-text
        span.cg-lab {{ t('hub.place.circuits') }}
        span.cg-name {{ t('circuits.chips', { n: chipsAvailable() }) }}
      span.cg-plus(:key="`n${chipGain.id}`") +{{ chipGain.n }}
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import { addHudTicker, hud } from '@/game/state/hud'
import { chipsAvailable } from '@/game/state/profile'
import { chipGain } from '@/game/state/screenFx'

/**
 * A Skill Chip for the Chip Lab, gained by a level-up or found: a plate on the
 * right edge, over the controls, with the chip, how many came and how many wait
 * to be fitted. It was one line among the toasts (owner, 2026-12-26: "more
 * dominantly").
 *
 * It stays `SHOW_S` seconds of PLAY (the HUD ticker's clock: a pause, a modal
 * or an ad holds it). It takes no taps: a thumb on its way to a button goes
 * through it.
 */
const SHOW_S = 5
const { t } = useI18n()
let seen = 0
let left = 0
let off: (() => void) | null = null
onMounted(() => {
  off = addHudTicker((dt) => {
    if (!chipGain.n || hud.phase !== 'play') return
    if (seen !== chipGain.id) { seen = chipGain.id; left = SHOW_S }
    left -= dt
    if (left <= 0) chipGain.n = 0
  })
})
onUnmounted(() => {
  off?.()
  chipGain.n = 0
})
</script>

<style scoped lang="sass">
@use '@/assets/css/tech' as *
.chip-gain
  position: absolute
  // Over the Repair Gel, the topmost button (`ActionButtons.vue`); on touch
  // FIRE stands over that one.
  --cg-top: calc(clamp(14px, 4vmin, 32px) + clamp(76px, 17.5vmin, 110px) + clamp(44px, 10vmin, 60px) + 26px)
  right: calc(env(safe-area-inset-right, 0px) + clamp(12px, 3.5vmin, 28px))
  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--cg-top))
  z-index: 3
  display: flex
  align-items: center
  gap: clamp(8px, 1.8vmin, 14px)
  max-width: min(62vw, 340px)
  box-sizing: border-box
  padding: clamp(7px, 1.6vmin, 12px) clamp(10px, 2.2vmin, 16px)
  font-family: var(--font-ui)
  pointer-events: none
  +tech-plate(var(--ui-ok), linear-gradient(180deg, #0f4a38, #081a24), 0.7rem)
  &.touch
    bottom: calc(env(safe-area-inset-bottom, 0px) + var(--cg-top) + clamp(64px, 14vmin, 88px) + 14px)
.cg-ico
  flex: none
  box-sizing: border-box
  width: clamp(40px, 9vmin, 58px)
  aspect-ratio: 8 / 7
  padding: clamp(7px, 1.6vmin, 11px) clamp(9px, 2vmin, 13px)
  color: var(--ui-ink)
  +tech-hex(var(--ui-ok), radial-gradient(circle at 40% 30%, #ffffff, #5df0a8 70%), var(--ui-edge))
  animation: cg-pop 0.6s cubic-bezier(0.2, 1.9, 0.4, 1)
.cg-text
  display: flex
  flex-direction: column
  min-width: 0
  line-height: 1.2
.cg-lab
  font-size: clamp(11px, 2.2vmin, 14px)
  font-weight: 700
  letter-spacing: 0.06em
  text-transform: uppercase
  color: #a9ffd6
.cg-name
  font-size: clamp(14px, 3vmin, 19px)
  font-weight: 700
  color: #ffffff
.cg-plus
  flex: none
  font-size: clamp(22px, 5vmin, 34px)
  font-weight: 800
  color: var(--ui-gold-hi)
  text-shadow: var(--ui-text-outline)
  animation: cg-pop 0.6s 0.12s cubic-bezier(0.2, 1.9, 0.4, 1) backwards
.chip-enter-active
  transition: transform 0.35s cubic-bezier(0.2, 1.4, 0.4, 1), opacity 0.2s
.chip-leave-active
  transition: transform 0.25s ease-in, opacity 0.25s
.chip-enter-from, .chip-leave-to
  opacity: 0
  transform: translateX(110%)
@keyframes cg-pop
  0%
    transform: scale(0.2)
  60%
    transform: scale(1.25)
@media (prefers-reduced-motion: reduce)
  .cg-ico, .cg-plus
    animation: none
  .chip-enter-from, .chip-leave-to
    transform: none
</style>
