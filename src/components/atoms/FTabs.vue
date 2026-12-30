<script setup lang="ts">
export interface TabOption {
  label: string
  value: string | number
  /** Optional image icon shown instead of the label. */
  icon?: string
}

interface Props {
  modelValue: string | number
  options: TabOption[]
}

defineProps<Props>()
const emit = defineEmits(['update:modelValue'])

const selectTab = (value: string | number): void => {
  emit('update:modelValue', value)
}
</script>

<template lang="pug">
  //- The row scrolls horizontally rather than wrapping: on a 320px phone with
  //- four tabs, wrapping would push the modal content down and the previous
  //- fixed padding compensation would no longer clear the header.
  div.f-tabs(role="tablist")
    button.f-tabs__tab(
      v-for="tab in options"
      :key="tab.value"
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.value"
      :class="{ 'is-active': modelValue === tab.value }"
      @click="selectTab(tab.value)"
    )
      span.f-tabs__body
        img.f-tabs__icon(v-if="tab.icon" :src="tab.icon" :alt="tab.label" draggable="false")
        span.f-tabs__label(v-else) {{ tab.label }}
</template>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.f-tabs
  display: flex
  align-items: flex-end
  justify-content: center
  gap: 0.15rem
  max-width: 100%
  padding-inline: clamp(0.25rem, 2vw, 1rem)
  overflow-x: auto
  overflow-y: hidden
  scrollbar-width: none

  &::-webkit-scrollbar
    display: none

.f-tabs__tab
  position: relative
  flex: 0 0 auto
  // Floor so a tab can never render as an invisible sliver.
  min-width: 3.25rem
  min-height: 2.5rem
  padding: 0
  border: 0
  background: none
  cursor: pointer
  -webkit-tap-highlight-color: transparent
  &:focus
    outline: none
  &:hover .f-tabs__body
    filter: brightness(1.15)
  &:focus-visible .f-tabs__body
    +focus
  &.is-active
    z-index: 10

// A folder tab with cut corners, open at its foot.
.f-tabs__body
  position: relative
  display: flex
  align-items: center
  justify-content: center
  box-sizing: border-box
  min-height: 2.5rem
  padding: 0.55rem clamp(0.85rem, 3.4vw, 1.4rem) 0.35rem
  +part('tab', 62, 62, 0, 62, calc(var(--gu) * 0.82))
  .f-tabs__tab.is-active &
    min-height: 2.8rem
    +swap('tab-on')

.f-tabs__label
  font-weight: 700
  white-space: nowrap
  font-size: clamp(0.75rem, 2.9vw, 1rem)
  +cream
  // The open tab is ivory: dark words, no outline.
  .f-tabs__tab.is-active &
    color: var(--ui-ink)
    text-shadow: none

.f-tabs__icon
  width: clamp(1.15rem, 5vw, 1.75rem)
  height: clamp(1.15rem, 5vw, 1.75rem)
  object-fit: contain
  pointer-events: none
</style>
