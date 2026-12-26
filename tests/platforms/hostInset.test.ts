import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hostTakes } from '@/platforms/crazygames/hostInset'

// #240: on an iPhone the game's frame on CrazyGames' page lies right of a bar
// that keeps clear of the camera island already; iOS still gives the frame the
// phone's whole left inset. Numbers from the owner's three pictures (852x393).
const INSET = 59
const left = (outer: number, inner: number): number => Math.max(0, INSET - hostTakes(outer, inner))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules() })

describe('the left inset on CrazyGames', () => {
  it('is gone beside the bar, on the website and in the app', () => {
    expect(left(788, 631)).toBe(0)
    expect(left(852, 758)).toBe(0)
  })
  it('stays whole in the app\'s fullscreen, and where the page hides its width', () => {
    expect(left(852, 852)).toBe(INSET)
    expect(left(0, 758)).toBe(INSET)
    expect(left(758, 852)).toBe(INSET)
  })
  it('a bar narrower than the island leaves the rest', () => {
    expect(left(852, 832)).toBe(INSET - 20)
  })
})

describe('keeping it in step', () => {
  const page = (framed: boolean) => {
    const on: Record<string, () => void> = {}
    const set = vi.fn()
    const win: Record<string, unknown> = { outerWidth: 852, innerWidth: 758, addEventListener: (n: string, f: () => void) => { on[n] = f }, dispatchEvent: vi.fn((e: Event) => { on[e.type]?.() }) }
    win.self = win
    win.top = framed ? {} : win
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', { documentElement: { style: { setProperty: set } } })
    return { win, on, set }
  }
  it('follows into fullscreen, also when iOS settles the size late', async () => {
    vi.useFakeTimers()
    const { win, on, set } = page(true)
    ;(await import('@/platforms/crazygames/hostInset')).installHostInset()
    expect(set).toHaveBeenLastCalledWith('--host-left', '94px')
    on.resize!()
    win.innerWidth = 852
    vi.advanceTimersByTime(1300)
    expect(set).toHaveBeenLastCalledWith('--host-left', '0px')
    expect(set).toHaveBeenCalledTimes(2)
    // (The stick's home is measured on a resize: told once, not for ever)
    expect(win.dispatchEvent).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5000)
    expect(win.dispatchEvent).toHaveBeenCalledTimes(1)
  })
  it('does nothing outside a frame', async () => {
    const { set } = page(false)
    ;(await import('@/platforms/crazygames/hostInset')).installHostInset()
    expect(set).not.toHaveBeenCalled()
  })
})

it('no style goes round it: the left inset is read in one place', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : /\.(vue|sass|scss|css)$/.test(e.name) ? [join(dir, e.name)] : [])
  const uses = files('src').filter(f => /env\(\s*safe-area-inset-left\s*,/.test(readFileSync(f, 'utf8')))
  expect(uses.map(f => f.replace(/\\/g, '/'))).toEqual(['src/assets/css/index.sass'])
})
