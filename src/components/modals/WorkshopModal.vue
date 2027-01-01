<template lang="pug">
  FModal.workshop-modal(:model-value="open" :title="t('workshop.title')" tone="blue" :is-closable="false")
    div.shop(:class="{ beast: step > 0 }")
      div.purse
        GameIcon.coin(name="coin")
        span(aria-live="polite") {{ fmt(profile.coins) }}
      //- The dragon's door: how far he has come; it calls when he has grown or may eat.
      button.pet(v-if="step > 0" type="button" :class="{ news: grown || hungry }" :aria-label="`${t('dragon.title')}: ${stageName}, ${t('dragon.step', { n: step, max: ELDER })}`" @click="den = true")
        GameIcon.face(name="dragon")
        span.pet-words
          b {{ stageName }}
          span(dir="auto") {{ t('dragon.step', { n: step, max: ELDER }) }}
        b.pet-short(dir="ltr") {{ step }}/{{ ELDER }}
        span.pet-meal(v-if="hungry" :aria-label="t('dragon.meals', { n: profile.dragon.meals })")
          GameIcon(name="meat-gold")
          | {{ profile.dragon.meals }}
        GameIcon.pet-go(name="forward")
      ul.cards
        li.card(v-for="u in cards" :key="u.id" :class="[u.id, { can: u.can, bump: bumped === u.id }]")
          span.socket
            GameIcon(:name="u.icon")
          div.words
            div.name {{ t(`workshop.${u.id}.name`) }}
            div.desc {{ t(`workshop.${u.id}.desc`) }}
            div.stat(dir="ltr")
              span {{ u.now }}
              template(v-if="u.next")
                GameIcon.arrow(name="forward")
                b {{ u.next }}
            //- The volley as it leaves the barrel: a place for each ball there can be.
            div.volley(v-if="u.id === 'balls'" aria-hidden="true" dir="ltr")
              GameIcon.ball(v-for="n in MOST_BALLS" :key="n" name="ball" :class="{ mine: n <= volley, new: n === volley && bumped === 'balls' }")
          button.buy(
            type="button"
            :class="{ poor: !u.can, max: u.price === null, no: refused === u.id }"
            :disabled="u.price === null"
            :aria-label="u.price === null ? t('workshop.max') : t('workshop.buy', { name: t(`workshop.${u.id}.name`), n: fmt(u.price) })"
            @click="buy(u.id)"
          )
            template(v-if="u.price === null") {{ t('workshop.max') }}
            template(v-else)
              GameIcon.coin(name="coin")
              | {{ fmt(u.price) }}
    template(#footer)
      div.actions
        FButton(type="secondary" icon="settings" :icon-only="true" :aria-label="t('options.title')" @click="$emit('options')")
        FButton(v-if="canDuel()" type="secondary" icon="duel" :icon-only="true" :aria-label="t('duel.title')" @click="askDuel")
        //- One tap, one level on: easy, medium, hard.
        FButton.level(type="secondary" :icon="userDifficulty" icon-position="left" :label="t(`options.difficulties.${userDifficulty}`)" :aria-label="`${t('options.difficulty')}: ${t(`options.difficulties.${userDifficulty}`)}`" @click="nextDifficulty")
        FButton(v-if="boardModalEnabled" type="secondary" icon="leaderboard" :icon-only="true" :aria-label="t('leaderboard.title')" @click="board = true")
        //- Kongregate build only, while the player is a guest: a guest's stats count nowhere.
        FButton(v-if="showSignIn" type="secondary" :label="t('hub.kongSignIn')" :aria-label="t('hub.kongSignInAria', { portal })" @click="signIn")
        FButton(type="primary" icon="castle" :emphasis="1.12" :attention="true" :label="won ? t('battle.castle', { n: profile.castle }) : t('workshop.again')" @click="go")
  DragonModal(v-if="step > 0" v-model="den")
  LeaderboardModal(v-if="boardModalEnabled" v-model="board" :score="lifetimeFame()")
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import FButton from '@/components/atoms/FButton.vue'
import LeaderboardModal from '@/components/organisms/LeaderboardModal.vue'
import DragonModal from './DragonModal.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import { flow, startBattle } from '@/game/flow'
import { buyUpgrade, canBuy, dragonStep, lifetimeFame, priceOf, profile } from '@/game/state/profile'
import { MOST_BALLS, statOf, UPGRADES, type UpgradeId } from '@/game/data/upgrades'
import { ELDER, stageOf } from '@/game/data/dragon'
import { canDuel } from '@/game/duel/state'
import { bought } from '@/game/playtestLog'
import { sfx } from '@/game/audio/sfx'
import { haptic } from '@/use/useHaptics'
import { boardModalEnabled } from '@/use/useLeaderboard'
import { useKongregateSignIn } from '@/use/useKongregateSignIn'
import useUser from '@/use/useUser'
import { DIFFICULTIES } from '@/utils/enums'
import { formatCount } from '@/utils/localeNumber'
import { bcp47For } from '@/i18n/localeTag'

/** Between two castles: seven things to spend the coins on, and what each step brings. */
defineEmits<{ options: [] }>()
const { t, locale } = useI18n()
const askDuel = (): void => { flow.before = 'workshop'; flow.modal = 'duel' }
const open = computed(() => flow.modal === 'workshop')
const board = ref(false)
/** The dragon's own window (`DragonModal.vue`). */
const den = ref(false)
const step = computed(() => dragonStep())
const stageName = computed(() => t(`dragon.stages.${stageOf(step.value)}`))
const grown = computed(() => profile.dragon.seen < profile.dragon.step)
const hungry = computed(() => profile.dragon.meals > 0)
const { showSignIn, signIn, portal } = useKongregateSignIn()
const won = computed(() => !!flow.results?.won)
const fmt = (n: number): string => formatCount(Math.round(n), locale.value)
const show = (id: UpgradeId, level: number): string => {
  const v = statOf(id, level)
  if (id === 'loot') return new Intl.NumberFormat(bcp47For(String(locale.value)), { style: 'percent', numberingSystem: 'latn' }).format(v / 100)
  return id === 'shell' ? new Intl.NumberFormat(bcp47For(String(locale.value)), { minimumFractionDigits: 1, numberingSystem: 'latn' }).format(v) : fmt(v)
}
const cards = computed(() => UPGRADES.map((u) => {
  const level = profile.upgrades[u.id], price = priceOf(u.id)
  return { id: u.id, icon: u.icon, price, can: canBuy(u.id), now: show(u.id, level), next: price === null ? '' : show(u.id, level + 1) }
}))

const volley = computed(() => statOf('balls', profile.upgrades.balls))

const bumped = ref<UpgradeId | ''>('')
const refused = ref<UpgradeId | ''>('')
let timer: ReturnType<typeof setTimeout> | undefined
const mark = (which: typeof bumped, id: UpgradeId): void => {
  bumped.value = refused.value = ''
  clearTimeout(timer)
  requestAnimationFrame(() => { which.value = id; timer = setTimeout(() => { which.value = '' }, 450) })
}
const buy = (id: UpgradeId): void => {
  if (!buyUpgrade(id)) { mark(refused, id); sfx('denied'); return }
  bought(id, profile.upgrades[id])
  mark(bumped, id)
  sfx('upgrade')
  haptic('tick')
}
const { userDifficulty, setSettingValue } = useUser()
const nextDifficulty = (): void => setSettingValue('difficulty', DIFFICULTIES[(DIFFICULTIES.indexOf(userDifficulty.value) + 1) % DIFFICULTIES.length])
const go = (): void => { void startBattle() }
const onKey = (e: KeyboardEvent): void => {
  if (!open.value || board.value || den.value || e.repeat || (e.code !== 'Enter' && e.code !== 'NumpadEnter')) return
  if ((e.target as HTMLElement | null)?.closest?.('button')) return
  e.preventDefault()
  go()
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => { window.removeEventListener('keydown', onKey); clearTimeout(timer) })
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.shop
  display: flex
  flex-direction: column
  gap: 8px
  color: var(--ui-text)
  font-family: var(--font-ui)
.purse
  align-self: center
  display: inline-flex
  align-items: center
  gap: 0.3em
  padding: 0.22em 0.8em
  font-weight: 700
  font-size: clamp(20px, 5vmin, 30px)
  line-height: 1.1
  +tag('navy', 0.42em)
  +on-gold
  color: var(--ui-gold-hi)
.coin
  flex: none
  width: 1.2em
  height: 1.2em
.pet
  display: grid
  grid-template-columns: auto 1fr auto auto
  align-items: center
  gap: 10px
  min-height: var(--tap)
  padding: 8px 14px
  font-family: var(--font-ui)
  text-align: start
  cursor: pointer
  +panel
  &:hover
    filter: brightness(1.1)
  &:active
    transform: translateY(2px)
  &:focus-visible
    +focus
  &.news .face
    animation: pet-calls 1.4s ease-in-out infinite
.face
  width: clamp(44px, 10vmin, 62px)
  height: auto
  aspect-ratio: 1
.pet-words
  display: grid
  min-width: 0
  font-size: max(var(--type-min), clamp(12px, 2.5vmin, 15px))
  line-height: 1.2
  font-weight: 700
  color: var(--ui-gold-hi)
  b
    font-size: 1.25em
    color: var(--ui-text)
.pet-short
  display: none
  font-size: 18px
.pet-meal
  display: inline-flex
  align-items: center
  gap: 0.2em
  padding: 0.1em 0.6em 0.14em 0.3em
  font-weight: 700
  font-size: max(var(--type-min), clamp(13px, 2.7vmin, 17px))
  +tag('green', 0.45em)
  +cream
  .game-icon
    width: 1.6em
    height: 1.6em
.pet-go
  width: 1.4em
  height: 1.4em
.cards
  display: grid
  grid-template-columns: 1fr
  gap: 6px
  margin: 0
  padding: 0
  list-style: none
// Ivory, dark ink on it.
.card
  display: grid
  grid-template-columns: auto 1fr auto
  align-items: center
  gap: 10px
  padding: 11px 13px
  +card
  &.bump
    animation: card-bump 0.4s cubic-bezier(0.2, 1.8, 0.4, 1)
// What it is, painted.
.socket
  width: clamp(48px, 11vmin, 70px)
  aspect-ratio: 1
.words
  min-width: 0
  text-align: start
.name
  font-weight: 700
  font-size: max(var(--type-min), clamp(15px, 3.1vmin, 19px))
  line-height: 1.1
  // A long word breaks before it goes under the button.
  hyphens: auto
  overflow-wrap: anywhere
.desc
  color: var(--ui-on-soft)
  font-size: max(var(--type-min), clamp(12px, 2.4vmin, 14px))
  line-height: 1.2
.stat
  display: flex
  align-items: center
  gap: 0.35em
  font-weight: 700
  font-size: max(var(--type-min), clamp(13px, 2.7vmin, 16px))
  b
    color: var(--ui-on-good)
.arrow
  width: 1em
  height: 1em
.volley
  display: flex
  gap: 2px
  margin-top: 4px
.ball
  flex: 0 1 26px
  width: auto
  min-width: 0
  height: auto
  aspect-ratio: 1
  // Not bought yet: only its place.
  &:not(.mine)
    opacity: 0.22
    scale: 0.78
  &.new
    animation: ball-in 0.42s cubic-bezier(0.2, 1.9, 0.4, 1)
.buy
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 0.3em
  min-width: 5.4em
  min-height: max(var(--tap), 40px)
  padding: 0.3em 0.8em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), clamp(15px, 3vmin, 18px))
  cursor: pointer
  +tag('green', 0.6em)
  +cream
  &:hover:not(:disabled)
    filter: brightness(1.1)
  &:active
    transform: translateY(2px)
  &.poor
    +swap('sq-off')
  &.max
    +swap('sq-gold')
    +on-gold
    cursor: default
    // Two or three words in most languages: on two lines, never at the cost of the card's own.
    max-width: 7.4em
    font-size: max(var(--type-min), clamp(12px, 2.4vmin, 14px))
    line-height: 1.15
    text-align: center
  &.no
    +swap('sq-red')
    animation: buy-no 0.4s ease-out
.actions
  display: flex
  flex-wrap: nowrap
  gap: 10px
  align-items: center
  justify-content: center
// One under the other: seven of them are tall.
@media (max-width: 619px)
  .cards
    gap: 5px
  .card
    padding: 7px 13px
// The coins and the dragon side by side: one row less to scroll.
@media (max-width: 619px), (max-height: 460px)
  .shop.beast
    display: grid
    grid-template-columns: auto minmax(0, 1fr)
    align-items: center
    > .cards
      grid-column: 1 / -1
  .pet
    gap: 7px
    padding: 6px 11px
  .face
    width: 42px
  .pet-go
    display: none
// Upright there is room for one line in no language's words: the number says it.
@media (max-width: 619px)
  .pet-words
    display: none
  .pet-short
    display: block
    text-align: center
// Wide enough for two: no scrolling on a phone on its side.
@media (min-width: 620px)
  .cards
    grid-template-columns: 1fr 1fr
  // The volley over all the others: its own row.
  .card.balls
    grid-column: 1 / -1
// A small upright phone: all seven without scrolling.
@media (max-width: 380px) and (max-height: 720px)
  .shop
    gap: 5px
  .actions
    gap: 4px
  .desc
    display: none
  .card
    gap: 7px
    padding: 8px 9px
  .socket
    width: 42px
  .buy
    min-width: 4.2em
    padding-inline: 0.5em
    font-size: max(var(--type-min), 14px)
  .buy.max
    max-width: 6.4em
    font-size: var(--type-min)
@media (max-height: 460px)
  .shop
    gap: 5px
  .desc
    display: none
  .card
    padding: 9px 12px
@media (min-width: 620px) and (max-height: 460px)
  .cards
    grid-template-columns: repeat(3, minmax(0, 1fr))
  .card
    gap: 6px
  .socket
    width: clamp(38px, 6.4vw, 50px)
  .stat
    gap: 0.1em
    font-size: 12px
    letter-spacing: -0.02em
  .card
    grid-template-columns: auto 1fr
  .buy
    grid-column: 1 / -1
    min-height: 34px
  // Its own row: all of it side by side.
  .card.balls
    grid-template-columns: auto 1fr auto
    .words
      display: grid
      grid-template-columns: minmax(8.5em, auto) minmax(0, 1fr)
      align-items: center
      column-gap: 12px
    .volley
      grid-area: 1 / 2 / 3 / 3
      margin: 0
    .buy
      grid-column: auto
      min-width: 8em
@keyframes pet-calls
  50%
    transform: scale(1.12) rotate(-3deg)
@keyframes card-bump
  40%
    transform: scale(1.04)
@keyframes ball-in
  0%
    scale: 0.2
    opacity: 0
@keyframes buy-no
  20%, 60%
    translate: -6px 0
  40%, 80%
    translate: 6px 0
@media (prefers-reduced-motion: reduce)
  .card.bump, .buy.no, .ball.new, .pet.news .face
    animation: none
</style>

<style lang="sass">
.f-modal.workshop-modal .f-modal__container
  max-width: min(52rem, 96vw)
  // A small phone: all of its width, or the buttons below stick out in long languages.
  @media (max-width: 380px)
    width: calc(94vw / var(--ui-scale, 1))
    max-width: none
</style>
