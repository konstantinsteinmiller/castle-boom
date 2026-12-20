// @vitest-environment jsdom
// 2.6.4 playtests: the animated lesson boards cost weak phones 4–8 fps in
// every room they hang in. Per tier: strong 1024 × 640 at 12 Hz, medium
// 512 × 320 at 6 Hz without mipmaps, weak the same but each loop frame
// painted and uploaded once; nothing at all while the board is not live.
import { afterEach, describe, expect, it } from 'vitest'
import { MeshBasicMaterial } from 'three'
import { frameAt, loopFrames, resetScreenPlan, screenPlanFor, ScreenSurface } from '@/game/fx/screenSurface'
import { setDeviceTier } from '@/game/engine/sceneTier'

const STEP = 1 / 60
const run = (s: ScreenSurface, seconds: number, live = true): void => {
  for (let i = 0; i < Math.round(seconds * 60); i++) s.step(STEP, live)
}

afterEach(() => { setDeviceTier(null); resetScreenPlan() })

describe('screen plan per tier', () => {
  it('strong full size at 12 Hz, medium and weak half size at 6 Hz, only weak caches', () => {
    expect(screenPlanFor('strong')).toEqual({ scale: 1, hz: 12, mips: true, cache: false })
    expect(screenPlanFor('medium')).toEqual({ scale: 0.5, hz: 6, mips: false, cache: false })
    expect(screenPlanFor('weak')).toEqual({ scale: 0.5, hz: 6, mips: false, cache: true })
    expect(screenPlanFor('weak', true, true).hz).toBe(12)
  })
  it('steps through a loop frame by frame, wrapping', () => {
    const n = loopFrames(4.9, 6)
    expect(n).toBe(29)
    expect(frameAt(0, 4.9, n)).toBe(0)
    expect(frameAt(4.89, 4.9, n)).toBe(n - 1)
    expect(frameAt(4.9 + 0.01, 4.9, n)).toBe(0)
  })
})

const surface = (tier: 'weak' | 'medium' | 'strong', loop = 4.9): { s: ScreenSurface; mat: MeshBasicMaterial; painted: number[] } => {
  setDeviceTier(tier)
  resetScreenPlan()
  const painted: number[] = []
  const s = new ScreenSurface(loop, (u) => painted.push(u))
  const mat = new MeshBasicMaterial({ map: s.tex })
  s.bind(mat)
  return { s, mat, painted }
}

describe('ScreenSurface', () => {
  it('draws the canvas at 512 × 320 on medium and weak, 1024 × 640 on strong', () => {
    expect(surface('medium').s.canvas.width).toBe(512)
    expect(surface('weak').s.canvas.height).toBe(320)
    expect(surface('strong').s.canvas.width).toBe(1024)
    expect(surface('medium').s.tex.generateMipmaps).toBe(false)
  })
  it('paints nothing while the board is not live', () => {
    const { s } = surface('strong')
    run(s, 5, false)
    expect(s.paints).toBe(0)
  })
  it('repaints 12 times a second on strong and 6 on medium', () => {
    const a = surface('strong').s
    run(a, 2)
    expect(a.paints).toBeGreaterThanOrEqual(23)
    expect(a.paints).toBeLessThanOrEqual(25)
    const b = surface('medium').s
    run(b, 2)
    expect(b.paints).toBeGreaterThanOrEqual(11)
    expect(b.paints).toBeLessThanOrEqual(13)
  })
  it('weak: the first loop paints each frame once, later loops only swap textures', () => {
    const { s, mat } = surface('weak')
    run(s, 4.9)
    const first = s.paints
    expect(first).toBeGreaterThanOrEqual(27)
    expect(first).toBeLessThanOrEqual(29)
    run(s, 4.9 * 3)
    expect(s.paints - first).toBeLessThanOrEqual(2)
    expect(mat.map).not.toBe(s.tex)
    // Leaving the room frees them and puts the board's own texture back.
    s.release()
    expect(s.cached).toBe(0)
    expect(mat.map).toBe(s.tex)
  })
  it('weak: a cached loop draws its idle motion by loop time, so it repeats seamlessly', () => {
    const { s, painted } = surface('weak')
    run(s, 4.9)
    expect(Math.max(...painted)).toBeLessThan(4.9)
    expect(s.time).toBeLessThan(4.9)
  })
})
