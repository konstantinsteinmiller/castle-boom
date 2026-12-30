<template lang="pug">
  Transition(name="gate" @after-enter="app.setCovered(true)" @before-leave="app.setCovered(false)")
    div.battle-loading.no-os-ui(v-if="flow.loading")
      SplashBackdrop
      div.card
        div.sign {{ label }}
        div.hp-bar(role="progressbar" :aria-label="label" :aria-valuenow="Math.round(flow.loadProgress * 100)" aria-valuemin="0" aria-valuemax="100")
          div.hp-cells(aria-hidden="true")
          div.hp-lit(aria-hidden="true")
            div.hp-fill(:style="{ transform: `scaleX(${Math.max(0.04, flow.loadProgress).toFixed(4)})` }")
        LoaderMiniGame
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { flow } from '@/game/flow'
import { app } from '@/game/engine/app'
import LoaderMiniGame from '@/components/atoms/LoaderMiniGame.vue'
import SplashBackdrop from '@/components/atoms/SplashBackdrop.vue'

/** Between two battles: up the instant the button is tapped, while the next
 *  castle is built behind it (`flow.startBattle`, time-sliced). The bar is the
 *  boot loader's own (the global hp-* rules in index.html). */
const { t } = useI18n()
const label = computed(() => t('battle.castle', { n: flow.loadingCastle }))
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.battle-loading
  position: fixed
  inset: 0
  z-index: 60
  display: grid
  place-items: center
  pointer-events: auto
.card
  position: relative
  width: min(78vw, 420px)
  display: flex
  flex-direction: column
  align-items: center
  gap: clamp(16px, 4vmin, 30px)
.sign
  padding: 0.28em 1.35em 0.34em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: clamp(1.4rem, 7vmin, 2.8rem)
  line-height: 1.25
  white-space: nowrap
  +title('blue', 1.9em)
  +on-gold
.hp-bar
  width: 100%
.hp-fill
  transition-duration: 0.35s
.gate-enter-active
  transition: opacity 0.12s ease-out
.gate-leave-active
  transition: opacity 0.3s ease-in
.gate-enter-from, .gate-leave-to
  opacity: 0
</style>
