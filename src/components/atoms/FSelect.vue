<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import GameIcon from '@/components/icons/GameIcon.vue'

interface Option {
  value: string | number
  label: string
  /** The label's own language (a language picker's autonyms): its font
   *  fallback and its uppercasing follow it, not the UI's language. */
  lang?: string
}

interface Props {
  modelValue: string | number
  options: Option[]
  placeholder?: string
  label?: string
  maxHeight?: string
}

const props = withDefaults(defineProps<Props>(), {
  placeholder: 'SELECT...',
  maxHeight: '200px'
})

const emit = defineEmits(['update:modelValue'])

const isOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)

const selectedLabel = computed(() => {
  const option = props.options.find(opt => opt.value === props.modelValue)
  return option ? option.label : props.placeholder
})
const selectedLang = computed(() => props.options.find(opt => opt.value === props.modelValue)?.lang)

/** The list opens upward when there is more room above, and never runs past
 *  the viewport: on a 640×360 phone the difficulty list ran under the
 *  Options footer and cut "SCHWER" off (playtest 2026-10-07). */
const openUp = ref(false)
const listMax = ref(props.maxHeight)
const compact = ref(false)
const fitList = (): void => {
  const el = dropdownRef.value
  if (!el) return
  const r = el.getBoundingClientRect()
  // The box that clips it: the nearest scrolling ancestor (a modal's body),
  // else the viewport.
  let top = 0
  let bottom = window.innerHeight
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll' || o === 'hidden') {
      const b = p.getBoundingClientRect()
      top = Math.max(top, b.top)
      bottom = Math.min(bottom, b.bottom)
      break
    }
  }
  const below = bottom - r.bottom - 16
  const above = r.top - top - 16
  const want = parseFloat(props.maxHeight) || 200
  openUp.value = below < Math.min(want, 160) && above > below
  const room = Math.max(96, openUp.value ? above : below)
  listMax.value = `${Math.min(want, room)}px`
  // Short of room: tighter rows, so a short list still fits whole.
  compact.value = room < want
}
const toggle = () => {
  if (!isOpen.value) fitList()
  isOpen.value = !isOpen.value
}

const selectOption = (value: string | number) => {
  emit('update:modelValue', value)
  isOpen.value = false
}

// Close when clicking outside
const handleClickOutside = (event: MouseEvent) => {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => document.addEventListener('click', handleClickOutside))
onUnmounted(() => document.removeEventListener('click', handleClickOutside))
</script>

<template lang="pug">
  div.f-select(ref="dropdownRef")
    //- Label (Optional)
    div.label-text(v-if="label") {{ label }}

    //- The trigger: the painted drop-down.
    button.f-select__trigger(
      type="button"
      :class="{ 'is-open': isOpen }"
      :aria-expanded="isOpen"
      @click="toggle"
    )
      span.f-select__body
        span.f-select__value.text(:lang="selectedLang") {{ selectedLabel }}
        span.f-select__caret-wrap(:class="{ 'is-flipped': isOpen }")
          GameIcon.f-select__caret(name="down")

    //- The list: a dark plate of its own.
    transition(name="pop")
      div.f-select__menu(
        v-if="isOpen"
        :class="openUp ? 'is-up' : 'is-down'"
      )
        div.f-select__list.custom-scrollbar(:style="{ maxHeight: listMax }")
          div.f-select__item(
            v-for="option in options"
            :key="option.value"
            :class="{ 'is-selected': modelValue === option.value, 'is-compact': compact }"
            @click="selectOption(option.value)"
          )
            span.f-select__option.text(:lang="option.lang") {{ option.label }}
</template>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.f-select
  position: relative
  width: 100%

.f-select__trigger
  display: block
  position: relative
  width: 100%
  padding: 0
  border: 0
  background: none
  cursor: pointer
  user-select: none
  touch-action: manipulation
  -webkit-tap-highlight-color: transparent
  transition: transform 75ms ease-out, filter 75ms ease-out
  &:hover
    filter: brightness(1.1)
  &:active
    transform: scale(0.98)
  &:focus
    outline: none
  &:focus-visible
    +focus

// The `min-height` floor guarantees a legal touch target in every layout.
.f-select__body
  display: flex
  align-items: center
  justify-content: space-between
  box-sizing: border-box
  min-height: 2.75rem
  min-width: clamp(6rem, 40vw, 9rem)
  padding: clamp(0.4rem, 1.8vw, 0.75rem) 1.15rem
  +part('select', 44, 48, 44, 48, calc(2.75rem / 180))

.f-select__caret-wrap
  flex: 0 0 auto
  transition: transform 200ms
  &.is-flipped
    transform: rotate(180deg)
  .f-select__caret
    width: 1.35rem
    height: 1.35rem
    filter: drop-shadow(0 1px 1px rgba(10, 18, 30, 0.7))

.f-select__value
  display: block
  margin-inline-end: 0.5rem
  overflow: hidden
  text-overflow: ellipsis
  white-space: nowrap
  font-size: clamp(0.8rem, 3vw, 1.05rem)
  // (The outline of a descender is not to be cut by the ellipsis' box.)
  padding: 0.1em 2px

.f-select__menu
  position: absolute
  z-index: 1
  left: 0
  right: 0
  box-sizing: border-box
  padding: 0.6rem
  +tip
  filter: drop-shadow(0 0.4em 0.8em rgba(0, 0, 0, 0.55))
  &.is-down
    margin-top: 0.4rem
  &.is-up
    bottom: 100%
    margin-bottom: 0.4rem

.f-select__list
  overflow-y: auto

.f-select__item
  position: relative
  margin-bottom: 0.25rem
  padding: 0.75rem
  cursor: pointer
  border: 1px solid transparent
  transition: background-color 75ms
  &:last-child
    margin-bottom: 0
  &.is-compact
    padding: 0.375rem 0.75rem
  &:hover
    background: var(--ui-navy-hi)
  &:active
    transform: scale(0.97)
  &.is-selected
    border-color: var(--ui-brass)
    background: linear-gradient(180deg, #2f6cb8 50%, #21508f 50%)

.f-select__option
  display: block
  font-size: clamp(0.8rem, 3vw, 1rem)

.text, .label-text
  font-weight: 700
  +cream
.label-text
  margin: 0 0 0.25rem 0.25rem
  font-size: clamp(0.8rem, 3.2vw, 1.05rem)
  color: var(--ui-gold-hi)

/* Transition Animations */
.pop-enter-active, .pop-leave-active
  transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.1s

.pop-enter-from, .pop-leave-to
  opacity: 0
  transform: translateY(-10px) scale(0.95)
</style>
