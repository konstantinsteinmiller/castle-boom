<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import useUser, { isMobileLandscape, isNative } from '@/use/useUser'
import { setI18nLocale } from '@/i18n'
import { privacyOptionsRequired, showPrivacyOptions } from '@/use/useAds'
import { openExternal } from '@/utils/openExternal'
import FModal from '@/components/molecules/FModal.vue'
import FButton from '@/components/atoms/FButton.vue'
import FSlider from '@/components/atoms/FSlider.vue'
import FSelect from '@/components/atoms/FSelect.vue'
import DifficultySwitch from '@/components/molecules/DifficultySwitch.vue'
import ConfirmDialog from '@/components/atoms/ConfirmDialog.vue'
import { resetProgress } from '@/game/state/profile'
import { flushSaveForReset } from '@/use/useSaveStatus'
import { LANGUAGES, LANGUAGE_AUTONYMS } from '@/utils/enums'
import { bcp47For } from '@/i18n/localeTag'
import { hapticsAvailable, hapticsEnabled, setHapticsEnabled } from '@/use/useHaptics'
import { touchFirst } from '@/game/engine/touch'
import { dragon } from '@/game/data/dragon'
import { ACTIONS, bindKey, bindingsChanged, isBindable, primaryCode, resetBindings, type Action } from '@/game/engine/keyBindings'
import { keyboard, keyLabel, LAYOUTS, LAYOUT_NAMES, setAutoLayout, setManualLayout, type Layout } from '@/game/engine/keyLabels'

defineProps<{ isOpen: boolean }>()

const emit = defineEmits<{ (e: 'close'): void }>()

// Global scope so the Options UI strings resolve from the shared locale
// bundles (src/i18n/locales/*) — same source as the rest of the game.
const { t, locale }: any = useI18n({ useScope: 'global' })
const appI18n: any = (window as any).__i18n

const {
  setSettingValue,
  userLanguage,
  userSoundVolume,
  userMusicVolume
} = useUser()

// ─── Privacy (native builds) ───────────────────────────────────────────────
// Google Play wants the privacy policy reachable from inside the app. "Privacy
// settings" reopens the Google UMP consent form, only where it is required.
const privacyPolicyUrl: string = import.meta.env.VITE_APP_PRIVACY_POLICY_URL ?? ''
const showPrivacyLinks = computed(() => isNative && (!!privacyPolicyUrl || privacyOptionsRequired.value))
const openPrivacyPolicy = () => {
  if (privacyPolicyUrl) void openExternal(privacyPolicyUrl)
}

const currentTab = ref('general')

// The dropdown shows the language ON SCREEN, not the stored setting: a
// first-time player on a German portal saw German text with "English"
// selected, and picking English then changed nothing (#115). A pick is always
// the player's choice and always applied, even when it equals the stored one.
const chooseLanguage = (code: string): void => {
  setSettingValue('language', code)
  if (appI18n) void setI18nLocale(appI18n, code)
  else locale.value = code
}

watch(userLanguage, async (newValue: string) => {
  if (appI18n) {
    await setI18nLocale(appI18n, newValue)
  } else {
    locale.value = newValue
  }
})

const isMobile = computed(() => {
  return typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
})

const tabs = computed(() => {
  const list = [{ value: 'general', label: t('options.general') }]
  if (isMobile.value) return list
  const desk = list.concat({ label: t('options.audio'), value: 'audio' })
  // Keyboard layout and rebinding: a keyboard player's tab, never a phone's.
  return touchFirst() ? desk : desk.concat({ label: t('pause.controls'), value: 'controls' })
})

// Native-name dropdown — every option legible regardless of the active locale.
const languagesList = computed(() =>
  LANGUAGES.map(loc => ({
    value: loc,
    label: LANGUAGE_AUTONYMS[loc] ?? loc,
    lang: bcp47For(loc)
  }))
)

// ─── Vibration ──────────────────────────────────────────────────────────────
//
// `hapticsAvailable` is resolved once at module load and is false on every
// desktop and on every iPhone — `navigator.vibrate` is absent on iOS Safari
// entirely, and desktop Chrome ships it as a silent no-op. The row is therefore
// hidden rather than disabled: a settings control that provably cannot do
// anything on this device teaches the player that the settings lie.
//
// An `FSelect` rather than a bespoke switch, because every other control on
// this tab is one and the modal has no toggle atom — a one-off switch here
// would be the only control in the game that looks like that.
const hapticsList = computed(() => [
  { value: 'on', label: t('options.on') },
  { value: 'off', label: t('options.off') }
])

// ─── Controls: keyboard layout + key rebinding ──────────────────────────────
//
// Keys are PHYSICAL (`engine/keyBindings.ts`); the layout only decides what
// they are called (`engine/keyLabels.ts`). Auto-detect on: the detected
// layout names them; off: the one picked here does.
const layoutList = LAYOUTS.map(l => ({ value: l, label: LAYOUT_NAMES[l] }))
const detectedName = computed(() => LAYOUT_NAMES[keyboard.detected ?? 'qwerty'])
const pickLayout = (v: string): void => { if ((LAYOUTS as string[]).includes(v)) setManualLayout(v as Layout) }

/** The action waiting for its new key, if any. */
/** (His key only where there is a dragon.) */
const actions = ACTIONS.filter(a => a !== 'dragon' || dragon.on)
const capturing = ref<Action | null>(null)
const onCapture = (e: KeyboardEvent): void => {
  const a = capturing.value
  if (!a) return
  // Ours alone: the game's own key handler must not also act on this press.
  e.preventDefault()
  e.stopImmediatePropagation()
  if (e.code === 'Escape') { stopCapture(); return }
  if (!isBindable(e.code)) return
  bindKey(a, e.code)
  stopCapture()
}
const stopCapture = (): void => {
  capturing.value = null
  window.removeEventListener('keydown', onCapture, true)
}
const startCapture = (a: Action): void => {
  if (capturing.value === a) { stopCapture(); return }
  capturing.value = a
  window.addEventListener('keydown', onCapture, true)
}
// ─── Reset progress ─────────────────────────────────────────────────────────
// Wipes the run (never the settings), pushes the empty save to the cloud, then
// reloads: every module holding a copy of the old run starts clean, and the
// game opens on its first launch again.
const resetAsking = ref(false)
const doReset = async (): Promise<void> => {
  resetAsking.value = false
  resetProgress()
  // Reload only once the backend has the wiped save: on CrazyGames the reload
  // drops the in-memory copy, so a reset the cloud never got is the old run again.
  await flushSaveForReset()
  window.location.reload()
}
watch(currentTab, stopCapture)
onUnmounted(stopCapture)
</script>

<template lang="pug">
  FModal(
    :model-value="isOpen"
    :is-closable="false"
    :title="t('options.title')"
    :tabs="tabs"
    v-model:activeTab="currentTab"
    @update:model-value="emit('close')"
  )
    div(v-if="currentTab === 'general'")
      //- Landscape mobile lays the controls out in 2 columns so all of them
      //- (language, the two sliders, vibration) fit the short viewport without
      //- the footer overlapping them.
      div(:class="isMobileLandscape ? 'grid grid-cols-2 gap-x-4 gap-y-1 p-1 items-start' : 'flex flex-col gap-2 p-2'")
        div(class="z-[20] flex flex-col gap-2")
          FSelect(
            :label="t('options.language')"
            :options="languagesList"
            :model-value="locale"
            @update:model-value="chooseLanguage($event)"
          )
        DifficultySwitch(class="z-[10]")
        hr.rule(v-if="!isMobileLandscape")
        FSlider.px-4(class="!py-1 !pb-3 w-full max-w-[min(20rem,90%)]" :model-value="userSoundVolume" @update:modelValue="setSettingValue('sound', $event)" :label="t('options.soundEffects')" :min="0" :max="1" :step="0.01")
        FSlider.px-4(class="!py-1 !pb-2 w-full max-w-[min(20rem,90%)]" :model-value="userMusicVolume" @update:modelValue="setSettingValue('music', $event)" :label="t('options.music')" :min="0" :max="1" :step="0.01")
        //- Vibration: phones only (hidden where there is no motor).
        div(v-if="hapticsAvailable" class="z-[5] flex flex-col gap-1")
          FSelect(
            :label="t('options.haptics')"
            :options="hapticsList"
            :model-value="hapticsEnabled ? 'on' : 'off'"
            @update:model-value="setHapticsEnabled($event === 'on')"
          )

    div(v-else-if="currentTab === 'audio'").flex.flex-col.justify-between.items-center
      FSlider.px-4(class="!py-1 !pb-3 w-full max-w-[min(20rem,90%)]" :model-value="userSoundVolume" @update:modelValue="setSettingValue('sound', $event)" :label="t('options.soundEffects')" :min="0" :max="1" :step="0.01")
      FSlider.px-4(class="!py-1 !pb-2 w-full max-w-[min(20rem,90%)]" :model-value="userMusicVolume" @update:modelValue="setSettingValue('music', $event)" :label="t('options.music')" :min="0" :max="1" :step="0.01")

    div(v-else-if="currentTab === 'controls'").flex.flex-col.gap-2.p-2
      div(class="z-[20] flex flex-col gap-1")
        FSelect(
          :label="t('options.keyboard.auto')"
          :options="hapticsList"
          :model-value="keyboard.auto ? 'on' : 'off'"
          @update:model-value="setAutoLayout($event === 'on')"
        )
        p.text-white.game-text.opacity-70.leading-tight.px-1(v-if="keyboard.auto" class="text-[10px] md:text-xs") {{ t('options.keyboard.detected', { layout: detectedName }) }}
      div(v-if="!keyboard.auto" class="z-[10] flex flex-col gap-1")
        FSelect(
          :label="t('options.keyboard.layout')"
          :options="layoutList"
          :model-value="keyboard.manual"
          @update:model-value="pickLayout"
        )
      hr.rule
      div.flex.items-center.justify-between.px-1
        span.text-white.game-text(class="text-xs md:text-sm") {{ t('options.keyboard.bindings') }}
        button.reset-keys(type="button" :disabled="!bindingsChanged()" @click="resetBindings()") {{ t('options.keyboard.reset') }}
      p.text-white.game-text.px-1(v-if="capturing" class="text-[10px] md:text-xs") {{ t('options.keyboard.press') }}
      ul.bindings
        li.bind-row(v-for="a in actions" :key="a")
          span.bind-name {{ t(`options.actions.${a}`) }}
          button.bind-key(type="button" :class="{ waiting: capturing === a }" @click="startCapture(a)") {{ capturing === a ? '…' : keyLabel(primaryCode(a)) }}

    ConfirmDialog(
      v-if="resetAsking"
      :title="t('options.resetAsk')"
      :confirm-label="t('options.resetConfirm')"
      danger
      @confirm="doReset"
      @cancel="resetAsking = false"
    ) {{ t('options.resetBody') }}

    template(#footer)
      div.opt-foot.flex.flex-wrap.items-center.justify-center.gap-2
        FButton(v-if="showPrivacyLinks && privacyPolicyUrl" class="px-4 sm:px-6" type="secondary" @click="openPrivacyPolicy") {{ t('privacy.policy') }}
        FButton(v-if="showPrivacyLinks && privacyOptionsRequired" class="px-4 sm:px-6" type="secondary" @click="showPrivacyOptions") {{ t('privacy.settings') }}
        //- Start over (General tab). In the footer so it is always on screen, never under a scroll; danger tone and a second question before it does anything.
        FButton.reset-progress(v-if="currentTab === 'general'" class="px-4 sm:px-6" type="danger" @click="resetAsking = true") {{ t('options.resetProgress') }}
        FButton(class="px-6 sm:px-8" @click="emit('close')") {{ t('options.close') }}
</template>

<style lang="sass" scoped>
@use '@/assets/css/kit' as *

// A phone on its side: the footer's buttons share ONE row (Reset progress,
// Close), smaller, instead of wrapping onto a second line.
@media (orientation: landscape) and (max-height: 540px)
  .opt-foot
    flex-wrap: nowrap
    gap: 6px
    width: 100%
    > *
      flex: 0 0 auto
    // The buttons set their own size inline; this wins over it.
    :deep(.f-button)
      --fbtn-font: 0.84rem !important
      --fbtn-px: 0.45rem !important
      --fbtn-min-w: 0 !important
      padding-inline: 8px !important

// A gold line with a jewel in it.
.rule
  width: min(100%, 15rem)
  height: 1.1rem
  margin: 0.15rem auto
  border: 0
  background: art('rule') center / contain no-repeat
.bindings
  display: grid
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr))
  gap: 4px 12px
  max-height: min(46vh, 22rem)
  overflow-y: auto
  margin: 0
  padding: 0 4px
  list-style: none
.bind-row
  display: flex
  align-items: center
  justify-content: space-between
  gap: 8px
  padding: 4px 8px
  background: rgba(12, 21, 35, 0.55)
  border-bottom: 1px solid rgba(211, 160, 74, 0.35)
.bind-name
  color: var(--ui-text)
  font-size: max(var(--type-min), clamp(12px, 2.5vmin, 14px))
  line-height: 1.2
.bind-key
  min-width: 2.4em
  height: 2.1em
  padding: 0 0.7em 0.1em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), 12px)
  cursor: pointer
  +part('key', 50, $u: calc(2.1em / 180))
  color: var(--ui-ink)
  text-shadow: none
  // Waiting for the key press: gold and breathing.
  &.waiting
    +tag('gold', 0.5em)
    animation: key-wait 0.9s ease-in-out infinite
.reset-keys
  padding: 0.45em 1em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), 13px)
  cursor: pointer
  +tag('blue', 0.5em)
  +cream
  &:disabled
    opacity: 0.45
    cursor: default
@keyframes key-wait
  50%
    transform: scale(1.08)
</style>
