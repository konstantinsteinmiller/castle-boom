// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Poki's playtest films show battle AND interface. The recorder films canvases
 * only, so the game names the battle's own and a layer the interface is painted
 * into. What it really films is held against the screen by
 * `pnpm poki:rec-probe` (in `deploy:poki`); these pin the handover.
 */
const read = (p: string): string => readFileSync(resolve(__dirname, '../..', p), 'utf8')

const ctx = (): Record<string, unknown> => new Proxy({} as Record<string, unknown>, {
  get: (t, k: string) => t[k] ?? (k === 'measureText' ? (s: string) => ({ width: s.length * 8 }) : () => undefined),
  set: (t, k: string, v) => { t[k] = v; return true }
})

let written: number
class Feed {
  kind = 'video'
  readyState = 'live'
  writable = { getWriter: () => ({ desiredSize: 1, write: async () => { written++ } }) }
}
beforeEach(() => {
  vi.resetModules()
  written = 0
  document.body.innerHTML = ''
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const g = ctx(); g.canvas = this; return g as never
  } as never)
  vi.stubGlobal('MediaStreamTrackGenerator', Feed)
  vi.stubGlobal('VideoFrame', class { close (): void { /* */ } })
  vi.stubGlobal('MediaStream', class { constructor (private t: unknown[]) {} getVideoTracks (): unknown[] { return this.t } })
  document.getAnimations = () => []
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete (window as unknown as { PokiSDK?: unknown }).PokiSDK })

const film = (): HTMLCanvasElement => document.getElementById('poki-film') as HTMLCanvasElement

describe('the film Poki\'s playtest recorder gets', () => {
  it('a player who is not recorded: one canvas, in the page, not displayed, nothing painted', async () => {
    const { offerRecordingSource } = await import('@/utils/pokiRecording')
    const sdk = { playtestSetCanvas: vi.fn() }
    offerRecordingSource(sdk)
    offerRecordingSource(sdk)
    expect(sdk.playtestSetCanvas).toHaveBeenCalledTimes(1)
    expect(sdk.playtestSetCanvas).toHaveBeenCalledWith(film())
    // In the page, or the recorder drops it and films the battle alone…
    expect(document.body.contains(film())).toBe(true)
    // …and not displayed: a second full-window canvas costs a slow computer a quarter of its pictures.
    expect(film().style.display).toBe('none')
    await new Promise((r) => setTimeout(r, 50))
    expect(written).toBe(0)
  })

  it('no SDK, or one that does not record: nothing', async () => {
    const { offerRecordingSource } = await import('@/utils/pokiRecording')
    offerRecordingSource(null)
    offerRecordingSource({})
    expect(film()).toBeNull()
  })

  it('once it is filmed: the interface is sent, and the battle named under it as soon as it is on the page', async () => {
    const { offerRecordingSource } = await import('@/utils/pokiRecording')
    offerRecordingSource({ playtestSetCanvas: vi.fn() })
    // The core has replaced the loader by then.
    const core = { playtestSetCanvas: vi.fn() }
    ;(window as unknown as { PokiSDK: unknown }).PokiSDK = core
    const track = film().captureStream(24).getVideoTracks()[0]! as unknown as { readyState: string }
    await vi.waitFor(() => expect(written).toBeGreaterThan(0))
    expect(core.playtestSetCanvas).not.toHaveBeenCalled()
    const battle = document.createElement('canvas')
    battle.className = 'game-canvas'
    document.body.appendChild(battle)
    await vi.waitFor(() => expect(core.playtestSetCanvas).toHaveBeenCalledWith([battle, film()]))
    // The recording ends: so does the painting.
    track.readyState = 'ended'
    await new Promise((r) => setTimeout(r, 250))
    const n = written
    document.body.appendChild(document.createElement('p'))
    await new Promise((r) => setTimeout(r, 250))
    expect(written).toBe(n)
  })

  it('the painter knows the battle\'s canvas by the name the renderer gives it', async () => {
    const { BATTLE } = await import('@/utils/recPainter')
    expect(read('src/game/engine/renderer.ts')).toContain(`canvas.className = '${BATTLE}'`)
  })

  it('lengths as the browser computes them', async () => {
    const { px } = await import('@/utils/recPainter')
    expect(px('12px', 100)).toBe(12)
    expect(px('25%', 200)).toBe(50)
    expect(px('calc(100% - 12px)', 100)).toBe(88)
    expect(px('calc(50% + -4px)', 100)).toBe(46)
    expect(px('auto', 100)).toBe(0)
  })

  it('it is offered before the SDK starts, and every upload is filmed first', () => {
    const plugin = read('src/utils/pokiPlugin.ts')
    expect(plugin.indexOf('offerRecordingSource(sdk)')).toBeGreaterThan(0)
    expect(plugin.indexOf('offerRecordingSource(sdk)')).toBeLessThan(plugin.indexOf('await sdk.init('))
    expect(read('tools/poki-deploy/deploy.mjs')).toContain('tools/poki-recorder/probe.mjs')
  })
})
