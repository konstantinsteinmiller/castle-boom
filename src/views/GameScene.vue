<template lang="pug">
  div.scene-root(ref="sceneRoot")
    div.canvas-host(ref="canvasHost")
    div.input-surface(ref="surface")
    HudWarm(v-if="flow.screen !== 'battle'")
    DuelHud(v-if="duel.on" @pause="openPause")
    BattleHud(v-else-if="flow.screen === 'battle'" @pause="openPause")
    GameModals(:options-open="optionsOpen" @options="optionsOpen = true" @close-options="optionsOpen = false")
    DuelModal(v-if="duelAsked" @options="optionsOpen = true")
    BattleLoading
    //- (Two players have their keys in the lower corners.)
    RenderStats(v-if="local" :style="duel.on ? { top: 'auto', bottom: '45%' } : undefined")
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import RenderStats from '@/components/atoms/RenderStats.vue'
import HudWarm from '@/components/battle/HudWarm.vue'
import BattleHud from '@/components/battle/BattleHud.vue'
import BattleLoading from '@/components/battle/BattleLoading.vue'
import { loadDuelHud, loadDuelModal, loadGameModals } from '@/game/lazy'
import { app } from '@/game/engine/app'
import { actionForCode } from '@/game/engine/keyBindings'
import { loadKeyboardLayout } from '@/game/engine/keyLabels'
import { adoptBootMode, currentBattle } from '@/game/boot'
import { flow, startBattle } from '@/game/flow'
import { firstShot } from '@/game/playtestLog'
import { attachBattleInput, releaseHeldInput } from '@/game/battle/input'
import { hud } from '@/game/battle/hud'
import { duel } from '@/game/duel/state'
import { made } from '@/game/state/lessons'
import { profile } from '@/game/state/profile'
import { registerGameCheats } from '@/game/cheats'
import { restEndless } from '@/use/hintRest'
import { isGamePaused, isAdShowing, isVisibilityHidden, isPlatformPaused } from '@/use/useGamePause'
import { isAnyModalOpen } from '@/use/useModalState'
import { isBattleLive, isCrazyGameplayLive, isGameplayLive, syncGameplayLifecycle, type GameplayLiveInputs } from '@/use/useGameplayLifecycle'
import { startGameMusic } from '@/use/useSound'
import { isLocalhost } from '@/utils/isLocalhost'
import { armNavigationGuard, disarmNavigationGuard } from '@/use/useBrowserGuard'

/**
 * The one game view: the canvas, the surface the player aims on, the battle's
 * interface and every modal. Modals acquire the pause gate (FModal →
 * useModalState), and the loop is suspended while any pause reason holds (ads,
 * modals, platform pause, hidden tab).
 */
registerGameCheats()

/** Frame rate, triangles and draw calls: a developer's own machine only. */
const local = isLocalhost()
const canvasHost = ref<HTMLElement | null>(null)
const sceneRoot = ref<HTMLElement | null>(null)
const surface = ref<HTMLElement | null>(null)
const optionsOpen = ref(false)
let stopResting: (() => void) | null = null
let detachInput: (() => void) | null = null

const playing = (): boolean => !flow.modal && !flow.loading && !optionsOpen.value && !isGamePaused.value
const openPause = (): void => {
  if (playing() && (hud.phase === 'intro' || isBattleLive(hud.phase))) flow.modal = duel.on ? 'duel' : 'pause'
}
/** A menu that only holds the game up (not a round's score). */
const closes = (): boolean => flow.modal === 'pause' || (flow.modal === 'duel' && !(duel.on && duel.winner >= 0))
const closeIt = (): void => { flow.modal = flow.before; flow.before = '' }

const onKey = (e: KeyboardEvent): void => {
  // Esc is not a pause key: the browser uses it to leave fullscreen (a portal
  // rule). It only closes what is open; P opens and closes the menu.
  if (e.code === 'Escape') {
    if (optionsOpen.value) optionsOpen.value = false
    else if (closes()) closeIt()
    else return
    e.preventDefault()
    return
  }
  if (e.code !== 'KeyP' || e.repeat || optionsOpen.value || actionForCode('KeyP')) return
  if (closes()) closeIt()
  else openPause()
}

onMounted(async () => {
  stopResting = restEndless(sceneRoot.value)
  if (!canvasHost.value || !surface.value) return
  app.attach(canvasHost.value)
  detachInput = attachBattleInput(surface.value, {
    live: playing,
    onFire: () => { if (duel.on) return; firstShot(); made('fire') },
    onGuard: (hit) => { if (hit && !duel.on) made('guard') }
  })
  void loadKeyboardLayout()
  app.setSuspended(isGamePaused.value)
  app.setWanted(true)
  // Music intent from the first frame; the context itself unlocks on the
  // first gesture (autoplay policy), and the gates keep it silent under ads.
  startGameMusic()
  window.addEventListener('keydown', onKey)
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__game = { app, flow, hud, profile, startBattle, battle: currentBattle }
  }
  // The loader's prepared first battle: the scene never builds its own copy
  // while the loader is still priming (see `adoptBootMode`).
  app.setMode(await adoptBootMode())
})

// An ad or a platform's pause takes the keyboard with it: nothing held before
// it may still be held after it.
watch([isAdShowing, isPlatformPaused, () => flow.modal], releaseHeldInput, { flush: 'sync' })
watch(isGamePaused, (p) => app.setSuspended(p))

// The portals' gameplay bracket (CrazyGames / Poki / Playgama). The rule is in
// `isGameplayLive`; the Poki arm defers a start inside its 50 ms bad-event
// window, so a modal closing in the same breath as an ad opening is safe.
const liveInputs = computed<GameplayLiveInputs>(() => ({
  phase: hud.phase,
  flowModal: flow.modal !== '' || flow.loading,
  anyModalOpen: isAnyModalOpen.value,
  adShowing: isAdShowing.value,
  visibilityHidden: isVisibilityHidden.value,
  platformPaused: isPlatformPaused.value
}))
const live = computed(() => isGameplayLive(liveInputs.value))
const crazyLive = computed(() => isCrazyGameplayLive(liveInputs.value))
watch([live, crazyLive], ([v, c]) => {
  syncGameplayLifecycle(v, c)
  // A swipe or a mouse gesture must not take the player off the page mid-battle.
  if (v) armNavigationGuard(false)
  else disarmNavigationGuard()
}, { immediate: true })

const GameModals = defineAsyncComponent(loadGameModals)
const DuelHud = defineAsyncComponent(loadDuelHud)
const DuelModal = defineAsyncComponent(loadDuelModal)
/** The two players' window comes when it is first asked for. */
const duelAsked = ref(false)
watch(() => flow.modal, (m) => { if (m === 'duel') { duelAsked.value = true; void loadDuelHud() } })

onUnmounted(() => {
  syncGameplayLifecycle(false)
  stopResting?.()
  detachInput?.()
  disarmNavigationGuard()
  window.removeEventListener('keydown', onKey)
  app.setWanted(false)
  app.detach()
})
</script>

<style scoped lang="sass">
.scene-root
  position: fixed
  inset: 0
  overflow: hidden
  background: #7fd6e8
.canvas-host
  position: absolute
  inset: 0
  // The canvas fills its host in CSS pixels; its backing store is css × dpr.
  :deep(canvas)
    display: block
    width: 100%
    height: 100%
    touch-action: none
.input-surface
  position: absolute
  inset: 0
  touch-action: none
  -webkit-user-select: none
  user-select: none
@media (pointer: fine)
  .input-surface
    cursor: crosshair
</style>
