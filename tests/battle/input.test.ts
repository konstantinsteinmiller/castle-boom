// @vitest-environment jsdom
// Mouse, finger and keys all come to the same three moves, on every keyboard.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const b = vi.hoisted(() => ({ aiming: true, steer: { x: 0, y: 0 }, setAim: vi.fn(), moveAim: vi.fn(), fire: vi.fn(), tapHook: vi.fn(), tap: vi.fn(() => true) }))
vi.mock('@/game/boot', () => ({ currentBattle: () => b }))
import { attachBattleInput, device, pressFire, releaseHeldInput, steered } from '@/game/battle/input'
import { hud } from '@/game/battle/hud'
import { bindKey, __resetBindingsForTests } from '@/game/engine/keyBindings'
import { keyLabel, __resetKeyboardForTests } from '@/game/engine/keyLabels'

let el: HTMLDivElement
let detach: () => void
let live = true
const hooks = { live: () => live, onFire: vi.fn(), onGuard: vi.fn() }
const pointer = (type: string, x: number, y: number, kind: 'mouse' | 'touch', more: object = {}) => {
  const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true })
  Object.defineProperties(e, { pointerType: { value: kind }, pointerId: { value: 1 }, movementX: { value: 5 }, movementY: { value: 0 }, ...more })
  el.dispatchEvent(e)
}
const key = (type: 'keydown' | 'keyup', code: string, k = '') => window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true, cancelable: true }))

beforeEach(() => {
  __resetBindingsForTests(); __resetKeyboardForTests()
  vi.clearAllMocks()
  live = true
  Object.assign(b, { aiming: true, steer: { x: 0, y: 0 } })
  hud.phase = 'aim'
  b.fire.mockImplementation(() => { if (hud.phase === 'aim') hud.phase = 'volley' })
  el = document.createElement('div')
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => ({}) })
  detach = attachBattleInput(el, hooks)
})
afterEach(() => { detach(); hud.phase = 'none'; hud.incoming = false })

describe('the mouse', () => {
  it('the reticle is where it is, a click fires', () => {
    pointer('pointermove', 750, 125, 'mouse')
    expect(b.setAim).toHaveBeenLastCalledWith(0.5, 0.5)
    expect(device.value).toBe('mouse')
    pointer('pointerdown', 750, 125, 'mouse')
    expect(b.fire).toHaveBeenCalledTimes(1)
    expect(hooks.onFire).toHaveBeenCalledTimes(1)
  })
})

describe('a finger', () => {
  it('pushes the reticle about, and neither that nor letting go fires', () => {
    pointer('pointerdown', 500, 400, 'touch')
    expect(b.fire).not.toHaveBeenCalled()
    pointer('pointermove', 600, 400, 'touch')
    expect(b.moveAim.mock.calls.at(-1)![0]).toBeGreaterThan(0)
    expect(steered.value).toBe(true)
    pointer('pointerup', 600, 400, 'touch')
    expect(b.fire).not.toHaveBeenCalled()
    expect(device.value).toBe('touch')
  })

  it('a short tap puts it there and does not fire; a trembling one is still a tap', () => {
    pointer('pointerdown', 250, 250, 'touch')
    pointer('pointermove', 256, 252, 'touch')
    pointer('pointerup', 256, 252, 'touch')
    expect(b.moveAim).not.toHaveBeenCalled()
    expect(b.setAim).toHaveBeenCalledTimes(1)
    expect(b.fire).not.toHaveBeenCalled()
  })

  it('the button fires, while a finger goes on steering', () => {
    pointer('pointerdown', 500, 400, 'touch')
    pointer('pointermove', 600, 400, 'touch')
    pressFire()
    expect(b.fire).toHaveBeenCalledTimes(1)
    expect(hooks.onFire).toHaveBeenCalledTimes(1)
    b.moveAim.mockClear()
    pointer('pointermove', 650, 400, 'touch')
    expect(b.moveAim).toHaveBeenCalledTimes(1)
  })

  it('the button shoots in the enemy\'s turn too, and does nothing in a pause', () => {
    hud.phase = 'enemy'; hud.guard = 2
    b.fire.mockImplementation(() => { hud.guard = 1 })
    pressFire()
    expect(hooks.onGuard).toHaveBeenCalledWith(true)
    live = false
    pressFire()
    expect(b.fire).toHaveBeenCalledTimes(1)
  })

  it('where there is only something to watch, a tap goes on', () => {
    hud.phase = 'watch'; b.aiming = false
    pointer('pointerdown', 250, 250, 'touch')
    pointer('pointerup', 250, 250, 'touch')
    expect(b.fire).toHaveBeenCalledTimes(1)
  })

  it('while the harpoon waits, a finger steers it, a tap is for the tower, and neither fires', () => {
    hud.phase = 'hook'; b.aiming = true
    pointer('pointerdown', 500, 400, 'touch')
    pointer('pointermove', 600, 400, 'touch')
    pointer('pointerup', 600, 400, 'touch')
    expect(b.moveAim).toHaveBeenCalledTimes(1)
    expect(b.tapHook).not.toHaveBeenCalled()
    pointer('pointerdown', 250, 250, 'touch')
    pointer('pointerup', 250, 250, 'touch')
    expect(b.tapHook).toHaveBeenCalledWith(250, 250)
    expect(b.fire).not.toHaveBeenCalled()
    pressFire()
    expect(b.fire).toHaveBeenCalledTimes(1)
  })

  it('in the enemy\'s turn it shoots shots down', () => {
    hud.phase = 'enemy'; hud.incoming = true
    pointer('pointerdown', 300, 200, 'touch')
    expect(b.tap).toHaveBeenCalledWith(300, 200)
    expect(hooks.onGuard).toHaveBeenCalledWith(true)
  })
})

describe('the keys', () => {
  it('hold to steer, both ways at once stand still, Space fires', () => {
    key('keydown', 'KeyD')
    expect(b.steer.x).toBe(1)
    key('keydown', 'ArrowLeft')
    expect(b.steer.x).toBe(0)
    key('keyup', 'KeyD')
    expect(b.steer.x).toBe(-1)
    key('keyup', 'ArrowLeft')
    key('keydown', 'Space')
    expect(b.fire).toHaveBeenCalledTimes(1)
  })

  it('a rebound key does it, the old one no longer', () => {
    bindKey('fire', 'KeyG')
    key('keydown', 'Space')
    expect(b.fire).not.toHaveBeenCalled()
    key('keydown', 'KeyG')
    expect(b.fire).toHaveBeenCalledTimes(1)
  })

  it('a key pressed in the game teaches the layout', () => {
    key('keydown', 'KeyW', 'z')
    expect(keyLabel('KeyA')).toBe('Q')
  })
})

it('nothing gets through a pause, and nothing held before it is held after', () => {
  key('keydown', 'KeyW')
  expect(b.steer.y).toBe(1)
  live = false
  releaseHeldInput()
  expect(b.steer.y).toBe(0)
  key('keydown', 'Space')
  pointer('pointerdown', 10, 10, 'mouse')
  expect(b.fire).not.toHaveBeenCalled()
})
