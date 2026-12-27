<template lang="pug">
  //- #227: the game's one mute (the HUD's speaker, F2) where the HUD is not
  //- up: the Lab walk's top bar, beside Pip's supplies, and the debrief,
  //- beside Skip. Without it a player who muted in a mission could not hear
  //- the voice lines there, nor find why.
  button.game-mute(
    v-if="ownMuteShown"
    type="button"
    :class="{ muted: gameMuted, pill }"
    :aria-label="t(gameMuted ? 'hud.unmute' : 'hud.mute')"
    :aria-pressed="gameMuted"
    @pointerdown.stop
    @click.stop="onMute"
  )
    GameIcon.gm-icon(:name="gameMuted ? 'sound-off' : 'sound'")
    KeyCap.gm-kc(v-if="keyboardLikely" code="F2")
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import KeyCap from '@/components/hud/KeyCap.vue'
import { gameMuted, ownMuteShown, toggleGameMute } from '@/use/useGameMute'
import { noteMuteTap } from '@/use/devCheats'
import { keyboardLikely } from '@/use/useKeyboardLikely'

/** `pill`: sized to the Lab's top-bar pills instead of the 48 px cutscene row. */
defineProps<{ pill?: boolean }>()
const { t } = useI18n()
const onMute = (): void => {
  noteMuteTap()
  toggleGameMute()
}
</script>

<style scoped lang="sass">
@use '@/assets/css/tech' as *
// The HUD's speaker chip: slate when sound is on, a dim plum plate and a coral
// crossed-out glyph when muted (the state is on the button).
.game-mute
  position: relative
  isolation: isolate
  display: inline-grid
  place-items: center
  box-sizing: border-box
  flex: 0 0 auto
  width: 48px
  height: 48px
  padding: 11px
  border: 0
  background: none
  color: var(--ui-slate-hi)
  cursor: pointer
  touch-action: manipulation
  pointer-events: auto
  --chip-tone: var(--ui-slate)
  filter: drop-shadow(0 0 0.4em color-mix(in srgb, var(--chip-tone) 35%, transparent))
  &::before
    content: ''
    position: absolute
    inset: 0
    z-index: -1
    pointer-events: none
    +tech-plate(var(--chip-tone), tech-fill(var(--chip-tone), 24%), 0.55rem, var(--ui-edge), false)
  +tap-area
  &.muted
    color: #ff9a8a
    &::before
      --plate-edge: #6b4a52
      --plate-fill: #{tech-fill(#6b4a52, 22%)}
  &:active
    transform: translateY(2px)
  &:focus-visible
    outline: 2px solid var(--ui-gold)
    outline-offset: 2px
  &.pill
    width: clamp(32px, 7vmin, 40px)
    height: clamp(32px, 7vmin, 40px)
    padding: clamp(6px, 1.4vmin, 8px)
.gm-icon
  width: 100%
  height: 100%
.gm-kc
  position: absolute
  left: 50%
  bottom: -0.6em
  transform: translateX(-50%)
  font-size: clamp(9px, 1.9vmin, 12px)
  pointer-events: none
</style>
