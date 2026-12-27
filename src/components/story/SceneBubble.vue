<template lang="pug">
  div.scene-say(aria-live="polite")
    div.bubble(
      v-if="sceneUi.key"
      ref="el"
      :key="sceneUi.seq"
      :class="[sceneUi.speaker, aside ? 'aside' : sceneUi.place, { beside }]"
    )
      //- His face with his words (#112: Vex spoke with no face on screen).
      img.face(v-if="sceneUi.speaker === 'vex' && vexFace" :src="vexFace" alt="" aria-hidden="true")
      span.who(v-if="sceneUi.speaker !== 'vex'") {{ t(`ending.speaker.${sceneUi.speaker}`) }}
      span.text {{ text }}
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { sceneUi, setSceneTextLookup } from '@/game/story/vexScene'
import { loadStreetModule } from '@/game/lazy'
import { flow } from '@/game/flow'
import { hubTab } from '@/components/hub/hubLesson'
import { addHudTicker, hud, hudView } from '@/game/state/hud'
import { placePlate, stage, zones } from '@/components/hud/hudLayout'

/**
 * The voiced story scenes' bubble (`story/vexScene.ts`): Dr. Vex's ornate red
 * transmission (the intro's style), or Atlas's cyan one where Atlas has no
 * bubble of its own (the hub). Placed by the scene: beside the boss's title
 * card, top centre, or centre. Read to screen readers as it changes.
 *
 * While Flux can fight, Vex's plate stands aside: small, under the objective
 * card (`placePlate`), never over the machine in front of him, its warning
 * ring or its health bar (playtest 3.0.2: it covered all three).
 */
const { t } = useI18n()
const fill = (params: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(params).map(([k, v]) => [k, t(v)]))
const text = computed(() => (sceneUi.key ? t(sceneUi.key, fill(sceneUi.params)) : ''))

/** Flux has the controls: no cutscene, and no boss's name card up. */
const aside = computed(() => flow.screen === 'mission' && hud.phase === 'play' && !hud.introCine && !stage.titleUp)
/** A station's panel is open in the Lab: the plate stands beside it, never
 *  over its title and its close button (playtest 3.0.2, small phones). */
const beside = computed(() => flow.screen === 'hub' && hubTab.value !== 'missions')
const el = ref<HTMLElement | null>(null)
let off: (() => void) | null = null
/** The plate last placed, and the zones it was placed against: measured
 *  again only for a new line or a new HUD layout (4 a second), not a frame. */
let doneFor: HTMLElement | null = null
let doneAt: object | null = null
const place = (): void => {
  const b = el.value
  if (!b || !aside.value) {
    if (b && doneFor === b) b.style.translate = ''
    doneFor = null
    return
  }
  // (Still under the name card's class for this one frame: the next places it.)
  if ((b === doneFor && zones.rects === doneAt) || !b.classList.contains('aside')) return
  doneFor = b
  doneAt = zones.rects
  const at = placePlate({ w: b.offsetWidth, h: b.offsetHeight }, zones.rects, hudView)
  b.style.translate = `${at.x.toFixed(0)}px ${at.y.toFixed(0)}px`
}

/** Dr. Vex's red skull face, the same picture as his holograms (once). */
const vexFace = ref('')
onMounted(async () => {
  off = addHudTicker(place)
  setSceneTextLookup((key, params) => t(key, fill(params)))
  try {
    const { vexFaceTexture } = await loadStreetModule()
    const img = vexFaceTexture().image as HTMLCanvasElement | undefined
    vexFace.value = img?.toDataURL?.('image/png') ?? ''
  } catch { vexFace.value = '' }
})
onUnmounted(() => {
  off?.()
  setSceneTextLookup(null)
})
</script>

<style scoped lang="sass">
@use '@/assets/css/tech' as *
.face
  float: left
  width: clamp(44px, 9vmin, 64px)
  height: auto
  margin: -4px 10px 0 -4px
  object-fit: cover
  +tech-hex-cut
.scene-say
  position: absolute
  inset: 0
  pointer-events: none
  // Over the hub's scene picture (35) and the ending's sting (20).
  z-index: 40
.bubble
  position: absolute
  left: 50%
  display: flex
  flex-direction: column
  align-items: center
  gap: 0.15em
  max-width: min(78vw, 440px)
  padding: 0.55em 1.5em 0.65em
  font-family: var(--font-ui)
  font-size: clamp(13px, 2.9vmin, 22px)
  line-height: 1.2
  text-align: center
  transform: translateX(-50%)
  animation: scene-pop 0.32s cubic-bezier(0.2, 1.5, 0.45, 1) both
  &.top
    top: calc(env(safe-area-inset-top, 0px) + clamp(56px, 11vh, 110px))
  // Under the boss's title card (its name and sector sit at 38–50 %).
  &.title
    top: 62%
  &.center
    top: 40%
  // A cutscene's caption: low, clear of the picture.
  &.low
    top: auto
    bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(64px, 14vh, 120px))
  // Beside a station's panel (`HubScreen.vue`'s left column: up to 62 % of the
  // width, 620 px of its own scale). Upright, the panel is a sheet far below.
  @media (orientation: landscape)
    &.beside
      left: calc(var(--safe-left) + min(62vw, 620px * var(--ui-scale, 1)) + 26px)
      right: calc(env(safe-area-inset-right, 0px) + 12px)
      width: fit-content
      max-width: none
      margin-inline: auto
      font-size: clamp(13px, 2.4vmin, 20px)
      transform: none
      animation-name: scene-pop-aside
  // Flux can fight: out of the way, at a spot from `place` (`translate`; the
  // pop keeps `transform`).
  &.aside
    left: 0
    top: 0
    flex-direction: row
    gap: 0.6em
    max-width: min(58vw, 300px)
    padding: 0.4em 1.1em 0.45em 0.7em
    font-size: clamp(12px, 2.3vmin, 17px)
    line-height: 1.15
    // A phone held sideways: narrow enough to stay beside the middle.
    @media (min-aspect-ratio: 1/1)
      max-width: clamp(132px, 21.8vw, 300px)
    text-align: left
    transform: none
    animation-name: scene-pop-aside
    .face
      float: none
      flex: none
      width: clamp(34px, 6vmin, 48px)
      margin: 0
    // A small phone held sideways: every pixel to the words, or the plate
    // grows so tall that nothing left of the fight holds it.
    @media (min-aspect-ratio: 1/1) and (max-height: 420px)
      gap: 0.4em
      padding: 0.3em 0.7em 0.35em 0.45em
      font-size: 11.5px
      .face
        width: 24px
// Every speaker is a tech plate in a tone of its own.
.bubble
  color: var(--ui-text)
  font-weight: 700
  text-shadow: var(--ui-text-outline)
// Dr. Vex: the intro's villain, in red.
.vex
  letter-spacing: 0.02em
  +tech-plate(var(--ui-danger), tech-fill(var(--ui-danger), 28%), 0.7em, var(--ui-edge), false)
  .who
    color: var(--ui-gold-hi)
// Atlas: the mission bubble's blue.
.atlas
  +tech-plate(var(--ui-blue), tech-fill(var(--ui-blue), 24%), 0.7em, var(--ui-edge), false)
  .who
    color: var(--ui-cyan-hi)
// Pip: the lab's small helper, in its warm amber.
.pip
  +tech-plate(var(--ui-gold), tech-fill(var(--ui-gold), 24%), 0.7em, var(--ui-edge), false)
  .who
    color: var(--ui-gold-hi)
.who
  font-size: 0.62em
  letter-spacing: 0.12em
  text-transform: uppercase
.text
  overflow-wrap: anywhere
@keyframes scene-pop
  0%
    transform: translateX(-50%) scale(0.4)
    opacity: 0
  60%
    transform: translateX(-50%) scale(1.06)
    opacity: 1
  100%
    transform: translateX(-50%) scale(1)
@keyframes scene-pop-aside
  0%
    transform: scale(0.4)
    opacity: 0
  60%
    transform: scale(1.06)
    opacity: 1
  100%
    transform: scale(1)
@media (prefers-reduced-motion: reduce)
  .bubble
    animation: none
</style>
