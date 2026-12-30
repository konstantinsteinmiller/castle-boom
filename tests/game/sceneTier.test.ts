// @vitest-environment jsdom
// How much there is to draw follows what the device manages: a slow one gets
// less, a display capped at 30 Hz gets it back, and the picture's own sharpness
// is never the price (`engine/renderer.ts` knows no tier).
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ weak: false, apple: false }))
vi.mock('@/use/deviceProfile', () => ({ deviceClass: () => (h.weak ? 'weak' : 'normal'), isAppleTouch: () => h.apple }))
import { deviceTier, noteBuilt, sampleFrame, setDeviceTier, shadowsOn, tierVerdict } from '@/game/engine/sceneTier'

const play = (fps: number, seconds = 4.2): boolean => {
  let now = false
  for (let t = 0; t < seconds * 1000; t += 1000 / fps) now = sampleFrame(1000 / fps) || now
  return now
}
beforeEach(() => { localStorage.clear(); h.weak = h.apple = false; setDeviceTier(null) })
afterEach(() => { vi.useRealTimers(); setDeviceTier(null) })

describe('shadows', () => {
  afterEach(() => { vi.unstubAllEnvs(); history.replaceState(null, '', '/') })

  it('only with VITE_APP_SHADOWS=true, and then only on strong devices', () => {
    for (const [flag, on] of [['true', true], ['false', false], ['', false]] as const) {
      vi.stubEnv('VITE_APP_SHADOWS', flag)
      expect(shadowsOn('strong'), `flag "${flag}"`).toBe(on)
      expect(shadowsOn('medium')).toBe(false)
      expect(shadowsOn('weak')).toBe(false)
    }
  })

  it('?shadows= asks for either, but never on a lesser device', () => {
    vi.stubEnv('VITE_APP_SHADOWS', 'false')
    history.replaceState(null, '', '/?shadows=on')
    expect(shadowsOn('strong')).toBe(true)
    expect(shadowsOn('medium')).toBe(false)
    vi.stubEnv('VITE_APP_SHADOWS', 'true')
    history.replaceState(null, '', '/?shadows=off')
    expect(shadowsOn('strong')).toBe(false)
  })
})

describe('the tier of a device', () => {
  it('its own word first', () => {
    expect(deviceTier()).toBe('strong')
    setDeviceTier(null); h.apple = true
    expect(deviceTier()).toBe('medium')
    setDeviceTier(null); h.weak = true
    expect(deviceTier()).toBe('weak')
  })

  it('60 fps stays; under 42 the next battle is lighter, and under 26 this one too', () => {
    noteBuilt(deviceTier())
    expect(play(60, 20)).toBe(false)
    expect(deviceTier()).toBe('strong')
    expect(play(35)).toBe(false)
    expect(deviceTier()).toBe('medium')
    setDeviceTier(null); localStorage.clear(); noteBuilt(deviceTier())
    expect(play(20)).toBe(true)
  })

  it('a step that helped is kept and remembered for a week', () => {
    noteBuilt(deviceTier())
    play(35)
    noteBuilt(deviceTier())
    play(55, 9)
    setDeviceTier(null)
    expect(deviceTier()).toBe('medium')
    vi.useFakeTimers({ now: Date.now() + 8 * 24 * 3600 * 1000 })
    setDeviceTier(null)
    expect(deviceTier()).toBe('strong')
  })

  it('a display capped at 30 Hz takes its tier back, and stops there', () => {
    noteBuilt(deviceTier())
    play(30)
    expect(deviceTier()).toBe('medium')
    noteBuilt(deviceTier())
    play(30)
    expect(deviceTier()).toBe('strong')
    noteBuilt(deviceTier())
    play(30, 20)
    expect(deviceTier()).toBe('strong')
    expect(tierVerdict(30, null)).toBe('down')
  })

  it('the resolution is not a rung of it', () => {
    expect(readFileSync('src/game/engine/renderer.ts', 'utf8')).not.toMatch(/sceneTier|deviceTier/)
  })
})
