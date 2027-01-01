import { ref } from 'vue'
import { actionForCode } from '../engine/keyBindings'
import { observeKey } from '../engine/keyLabels'
import { touchFirst } from '../engine/touch'
import { currentBattle } from '../boot'
import { dragon } from '../data/dragon'
import { duel } from '../duel/state'
import { hud } from './hud'

/**
 * ─── Aiming and firing ───────────────────────────────────────────────────────
 *
 * Mouse: the reticle is where the mouse is, a click fires. Finger: it pushes
 * the reticle about (it never hides under the finger), a short tap puts it
 * there, and neither ever fires: the cannon's button does (`FireButton.vue`),
 * under the other thumb. Keys: arrows or WASD, Space. In the enemy's turn a tap
 * on a shot shoots it down, and so does the button. The harpoon after it (`harpoon.ts`) is aimed and
 * thrown like a volley, and a finger on the swaying tower throws it too. The balls leave one after the
 * other, and the reticle can be walked along the wall while they do. The dragon's line (`dragon/`)
 * is drawn right under the finger or the held button; with keys Space begins and ends it.
 */

/** Which hand plays: the lessons and key hints follow it. */
export const device = ref<'touch' | 'mouse'>('mouse')
/** The reticle has been moved this turn (the lesson for it has done its job). */
export const steered = ref(false)
/** When the player last did anything (ms). */
export const touchedAt = ref(0)

/** A press this short (ms) that moved this little (px) is a tap. */
const TAP_MS = 260
const TAP_PX = 12
/** The reticle runs a little ahead of the finger. */
const REACH = 1.45

export interface InputHooks { live: () => boolean; onFire: () => void; onGuard: (hit: boolean) => void }

export const attachBattleInput = (el: HTMLElement, hooks: InputHooks): (() => void) => {
  device.value = touchFirst() ? 'touch' : 'mouse'
  let finger: { id: number; x: number; y: number; ox: number; oy: number; at: number; moved: boolean } | null = null
  const held = new Set<string>()

  const share = (e: PointerEvent): [number, number] => {
    const r = el.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2]
  }
  const noted = (): void => { touchedAt.value = performance.now() }
  const fire = (): void => {
    const b = currentBattle()
    if (!b) return
    const aimed = hud.phase === 'aim'
    b.fire()
    if (aimed && hud.phase === 'volley') hooks.onFire()
  }
  /** The key's and the button's: fire, or in the enemy's turn at the shot nearest to landing. */
  const act = (): void => {
    if (hud.phase !== 'enemy') { fire(); return }
    const before = hud.guard
    currentBattle()?.fire()
    hooks.onGuard(hud.guard < before)
  }
  pressed = () => {
    if (!hooks.live()) return
    device.value = 'touch'
    noted()
    act()
  }
  const tapAt = (e: PointerEvent): void => {
    const r = el.getBoundingClientRect()
    if (hud.guard > 0 || hud.incoming) hooks.onGuard(currentBattle()?.tap(e.clientX - r.left, e.clientY - r.top) ?? false)
  }

  /** The pointer that draws the dragon's line. */
  let pen: number | null = null
  const down = (e: PointerEvent): void => {
    if (!hooks.live() || (e.pointerType === 'mouse' && e.button !== 0)) return
    const b = currentBattle()
    if (!b) return
    noted()
    if (hud.phase === 'enemy') { device.value = e.pointerType === 'mouse' ? 'mouse' : 'touch'; tapAt(e); return }
    if (hud.drawing) {
      device.value = e.pointerType === 'mouse' ? 'mouse' : 'touch'
      if (pen !== null) return
      pen = e.pointerId
      try { el.setPointerCapture(e.pointerId) } catch { /* the finger is gone already */ }
      b.strokeFrom(...share(e))
      return
    }
    if (e.pointerType === 'mouse') {
      device.value = 'mouse'
      if (b.aiming) b.setAim(...share(e))
      fire()
      return
    }
    device.value = 'touch'
    if (finger) return
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, at: performance.now(), moved: false }
    try { el.setPointerCapture(e.pointerId) } catch { /* the finger is gone already */ }
  }
  const move = (e: PointerEvent): void => {
    const b = currentBattle()
    if (!b || !hooks.live()) return
    if (pen === e.pointerId) { noted(); b.strokeTo(...share(e)); return }
    if (e.pointerType === 'mouse') {
      if (!b.aiming) return
      device.value = 'mouse'
      b.setAim(...share(e))
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) { steered.value = true; noted() }
      return
    }
    if (!finger || e.pointerId !== finger.id) return
    const r = el.getBoundingClientRect()
    if (!finger.moved && Math.hypot(e.clientX - finger.ox, e.clientY - finger.oy) < TAP_PX) return
    // One pace on both axes: the shorter side of the screen measures it.
    const s = REACH * 2
    if (b.aiming) { b.moveAim((e.clientX - finger.x) / r.width * s, -(e.clientY - finger.y) / r.height * s); steered.value = true }
    finger.moved = true
    finger.x = e.clientX
    finger.y = e.clientY
    noted()
  }
  const up = (e: PointerEvent): void => {
    if (pen === e.pointerId) { pen = null; if (hooks.live()) currentBattle()?.strokeEnd(); return }
    if (!finger || e.pointerId !== finger.id) return
    const f = finger
    finger = null
    if (!hooks.live()) return
    const b = currentBattle()
    if (!b) return
    if (f.moved || performance.now() - f.at > TAP_MS * 2) return
    // (On the weak tower itself: the harpoon goes.)
    if (hud.phase === 'hook') { const r = el.getBoundingClientRect(); b.tapHook(e.clientX - r.left, e.clientY - r.top); return }
    // (Where there is only something to watch, a tap goes on.)
    if (b.aiming) { b.setAim(...share(e)); steered.value = true } else fire()
  }
  const cancel = (e: PointerEvent): void => { if (pen === e.pointerId) { pen = null; currentBattle()?.strokeEnd() } if (finger?.id === e.pointerId) finger = null }

  const steer = (): void => {
    const b = currentBattle()
    if (!b) return
    if (duel.on) return
    b.steer.x = (held.has('aimRight') ? 1 : 0) - (held.has('aimLeft') ? 1 : 0)
    b.steer.y = (held.has('aimUp') ? 1 : 0) - (held.has('aimDown') ? 1 : 0)
    if (b.aiming && (b.steer.x || b.steer.y)) { steered.value = true; device.value = 'mouse'; noted() }
  }
  const typing = (e: KeyboardEvent): boolean => {
    const t = e.target as HTMLElement | null
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')
  }
  const keyDown = (e: KeyboardEvent): void => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return
    observeKey(e)
    // (Two players have keys of their own: `duel/mode.ts`.)
    if (duel.on) return
    const a = actionForCode(e.code)
    if (!a || !hooks.live() || (a === 'dragon' && !dragon.on)) return
    e.preventDefault()
    noted()
    if (a === 'dragon') { if (!e.repeat) currentBattle()?.callDragon(); return }
    if (a !== 'fire') { held.add(a); steer(); return }
    if (!e.repeat) act()
  }
  const keyUp = (e: KeyboardEvent): void => {
    const a = actionForCode(e.code)
    if (a) { held.delete(a); steer() }
  }
  called = () => { if (hooks.live()) { noted(); currentBattle()?.callDragon() } }
  const release = (): void => { finger = null; pen = null; held.clear(); steer() }
  releaseHeld = release

  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', release)
  return () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', keyDown)
    window.removeEventListener('keyup', keyUp)
    window.removeEventListener('blur', release)
    releaseHeld = () => {}
    pressed = () => {}
    called = () => {}
  }
}

/** Nothing held before a pause, an ad or a modal may still be held after it. */
let releaseHeld: () => void = () => {}
/** The button on a touch screen. */
let pressed: () => void = () => {}
export const pressFire = (): void => pressed()
/** The dragon's button, on every screen. */
let called: () => void = () => {}
export const pressDragon = (): void => called()
export const releaseHeldInput = (): void => releaseHeld()
