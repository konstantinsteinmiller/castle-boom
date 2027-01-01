import { computed, ref, watch } from 'vue'
import { hud, link } from '../battle/hud'
import { device, steered, touchedAt } from '../battle/input'
import { countTip, profile, saveProfile } from './profile'

/**
 * ─── Lessons without words ───────────────────────────────────────────────────
 *
 * Three moves: aim, fire, shoot a shot down (and with `battle/rally.ts` strike one
 * back, once shooting them down is learned; with `battle/harpoon.ts` throw that, with `battle/dragon/` call him and draw his line). Each shows its glyph where the
 * move is made until the player has made it a few times, and never goes by a
 * clock. It is learned for each hand: a mouse player on a phone has not learned
 * to drag. A player who stands still for long sees the glyph again.
 */
export type LessonId = 'aim' | 'fire' | 'guard' | 'return' | 'harpoon' | 'dragon' | 'stroke'
/** So often made is learned. */
export const LEARNED_AFTER: Readonly<Record<LessonId, number>> = { aim: 2, fire: 3, guard: 2, return: 2, harpoon: 2, dragon: 2, stroke: 2 }
/** Idle this long (ms) in the player's own turn: the glyphs come back. */
export const IDLE_MS = 12_000

const tip = (id: LessonId): string => `lesson:${id}:${device.value}`
export const learned = (id: LessonId): boolean => (Number(profile.tips[tip(id)]) || 0) >= LEARNED_AFTER[id]

/** The player made the move. `flash` counts up: the glyph's green answer. */
export const flash = ref(0)
export const made = (id: LessonId): void => {
  if (learned(id)) return
  countTip(tip(id))
  flash.value++
  saveProfile()
}

link.learning = () => learned('guard') && !learned('return')
watch(() => hud.returnedId, () => made('return'))
link.hooking = () => !learned('harpoon')
watch(() => hud.hookedId, () => made('harpoon'))
watch(() => hud.burnedId, () => made('stroke'))

const idle = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null
const wait = (): void => {
  if (timer) clearTimeout(timer)
  idle.value = false
  if (hud.phase === 'aim' || hud.phase === 'dragon') timer = setTimeout(() => { idle.value = true }, IDLE_MS)
}
watch([() => hud.phase, touchedAt], wait)
watch(() => hud.phase, (p, was) => {
  if (p === 'aim') steered.value = false
  if (p === 'dragon') made('dragon')
  if (was === 'aim' && p === 'volley' && steered.value) made('aim')
})

export const lesson = computed<LessonId | null>(() => {
  if (hud.phase === 'aim') {
    if (hud.dragon && hud.meter >= 1 && !learned('dragon')) return 'dragon'
    if (!steered.value && (!learned('aim') || idle.value)) return 'aim'
    return !learned('fire') || idle.value ? 'fire' : null
  }
  if (hud.phase === 'dragon') return hud.drawing && !hud.inked && (!learned('stroke') || idle.value) ? 'stroke' : null
  if (hud.phase === 'hook') return hud.hook && !learned('harpoon') ? 'harpoon' : null
  if (hud.phase !== 'enemy') return null
  if (hud.gold && !learned('return')) return 'return'
  return hud.incoming && !hud.rally && hud.guard > 0 && !learned('guard') ? 'guard' : null
})
