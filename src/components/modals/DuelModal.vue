<template lang="pug">
  FModal.duel-modal(:model-value="open" :title="title" :tone="duel.winner === 1 ? 'red' : 'blue'" :is-closable="state !== 'over'" @update:model-value="(v) => !v && close()")
    div.duel(dir="ltr")
      div.score(v-if="duel.on" role="img" :aria-label="`${t('duel.blue')} ${duel.wins[0]}, ${t('duel.red')} ${duel.wins[1]}`")
        GameIcon.face(name="player-blue" :class="{ won: duel.winner === 0 }")
        b {{ duel.wins[0] }}
        span.colon :
        b {{ duel.wins[1] }}
        GameIcon.face(name="player-red" :class="{ won: duel.winner === 1 }")
      div.players(v-if="state !== 'over'")
        div.player(v-for="s in SIDES" :key="s" :class="s ? 'red' : 'blue'")
          div.who
            GameIcon.face(:name="s ? 'player-red' : 'player-blue'")
            span {{ t(s ? 'duel.red' : 'duel.blue') }}
          DuelKeys.keys(:side="s")
          dl.does(:dir="dir")
            div
              dt
                GameIcon(name="cannon")
              dd {{ t('pause.label.aim') }} + {{ t('pause.label.fire') }}
            div
              dt
                GameIcon(name="stopped")
              dd {{ t('pause.label.guard') }}
      p.how(v-if="state === 'new'" :dir="dir") {{ t('duel.how') }}
      div.castles(v-if="state !== 'paused'" role="radiogroup" :aria-label="t('battle.castleHp')")
        button.pick(
          v-for="n in DUEL_CASTLES" :key="n" type="button" role="radio"
          :class="{ on: n === castle }" :aria-checked="n === castle" :aria-label="t('battle.castle', { n })"
          @click="castle = n"
        )
          GameIcon(name="castle")
          b {{ n }}
    template(#footer)
      div.actions
        template(v-if="state === 'paused'")
          FButton(type="primary" icon="play" :label="t('pause.resume')" @click="close")
          FButton(type="secondary" icon="settings" :icon-only="true" :aria-label="t('options.title')" @click="$emit('options')")
          FButton(type="danger" icon="flag" :label="t('duel.leave')" @click="leave")
        template(v-else-if="state === 'over'")
          FButton(type="secondary" icon="castle" :label="t('duel.leave')" @click="leave")
          FButton(type="primary" icon="duel" :emphasis="1.12" :attention="true" :label="t('duel.again')" @click="go")
        FButton(v-else type="primary" icon="duel" :emphasis="1.12" :attention="true" :label="t('duel.start')" @click="go")
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import FButton from '@/components/atoms/FButton.vue'
import DuelKeys from '@/components/hud/DuelKeys.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import { flow, leaveDuel, startDuel } from '@/game/flow'
import { DUEL_CASTLES, duel, other, type Side } from '@/game/duel/state'

/**
 * Two players, before, between and after: who has which keys and which castle it
 * shall be; the score once a round is over; the same keys again in a pause.
 */
defineEmits<{ options: [] }>()
const { t, locale } = useI18n()
const SIDES: readonly Side[] = [0, 1]
const open = computed(() => flow.modal === 'duel')
const state = computed<'new' | 'paused' | 'over'>(() => !duel.on ? 'new' : duel.winner >= 0 ? 'over' : 'paused')
const title = computed(() => state.value === 'over' ? t(duel.winner ? 'duel.winRed' : 'duel.winBlue') : t(state.value === 'paused' ? 'pause.title' : 'duel.title'))
const dir = computed(() => String(locale.value) === 'ar' ? 'rtl' : 'ltr')
const castle = ref(duel.castle)
let openedAt = 0
watch(open, (o) => {
  if (!o) return
  openedAt = performance.now()
  // After a round the next castle is offered.
  castle.value = state.value === 'over' ? duel.castle % DUEL_CASTLES + 1 : duel.castle
}, { immediate: true })
const close = (): void => { flow.modal = flow.before; flow.before = '' }
const leave = (): void => { void leaveDuel() }
/** Who lost begins. */
const go = (): void => { void startDuel(castle.value, duel.on && duel.winner >= 0 ? other(duel.winner as Side) : 0, !duel.on) }
const onKey = (e: KeyboardEvent): void => {
  if (!open.value || e.repeat || (e.code !== 'Enter' && e.code !== 'NumpadEnter')) return
  if ((e.target as HTMLElement | null)?.closest?.('button')) return
  e.preventDefault()
  // (Red's own fire key: whoever still shoots has not read this yet.)
  if (performance.now() - openedAt < 900) return
  if (state.value === 'paused') close(); else go()
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.duel
  display: flex
  flex-direction: column
  align-items: center
  gap: clamp(10px, 2.2vmin, 16px)
  color: var(--ui-text)
  font-family: var(--font-ui)
.score
  display: flex
  align-items: center
  gap: 0.35em
  font-weight: 700
  font-size: clamp(38px, 9vmin, 64px)
  line-height: 1
  +cream
  .face
    width: 1.7em
    height: 1.7em
    &:not(.won)
      scale: 0.82
    &.won
      animation: hop 0.9s ease-in-out infinite
.players
  display: grid
  grid-template-columns: 1fr 1fr
  gap: clamp(8px, 1.8vmin, 14px)
  align-self: stretch
.player
  display: flex
  flex-direction: column
  align-items: center
  gap: clamp(8px, 1.8vmin, 13px)
  padding: clamp(12px, 2.6vmin, 20px)
  +tag('blue', 0.9em)
  &.red
    +swap('sq-red')
.who
  display: flex
  align-items: center
  gap: 0.4em
  font-weight: 700
  font-size: clamp(18px, 4.2vmin, 28px)
  +cream
  .face
    width: 2em
    height: 2em
.keys
  font-size: clamp(17px, 3.8vmin, 26px)
.does
  display: grid
  gap: 4px
  margin: 0
  font-weight: 700
  font-size: max(var(--type-min), clamp(13px, 2.6vmin, 16px))
  +cream
  div
    display: flex
    align-items: center
    gap: 0.5em
  dt .game-icon
    display: block
    width: 1.8em
    height: 1.8em
  dd
    margin: 0
.how
  margin: 0
  max-width: 34em
  text-align: center
  font-size: max(var(--type-min), clamp(14px, 2.7vmin, 17px))
  line-height: 1.35
.castles
  display: flex
  gap: 8px
.pick
  position: relative
  display: grid
  place-items: center
  width: clamp(54px, 12vmin, 78px)
  aspect-ratio: 1
  font-family: var(--font-ui)
  cursor: pointer
  +square('sq-off')
  .game-icon
    width: 70%
    height: 70%
  b
    position: absolute
    right: 2%
    bottom: 0
    min-width: 1.5em
    padding: 0.1em 0.3em 0.14em
    font-size: max(var(--type-min), clamp(13px, 2.7vmin, 17px))
    line-height: 1.1
    +tag('navy', 0.3em)
    +cream
  &.on
    +swap('sq-gold')
    scale: 1.08
  &:hover
    filter: brightness(1.1)
  &:focus-visible
    +focus
.actions
  display: flex
  flex-wrap: wrap
  gap: 10px
  justify-content: center
@keyframes hop
  40%
    transform: translateY(-9%) rotate(-3deg)
@media (prefers-reduced-motion: reduce)
  .score .face.won
    animation: none
</style>

<style lang="sass">
.f-modal.duel-modal .f-modal__container
  max-width: min(40rem, 96vw)
</style>
