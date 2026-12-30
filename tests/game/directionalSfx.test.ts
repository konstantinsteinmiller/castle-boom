// A sound tells where it came from: `sfx(name, pan, gain, muffle)` pans it and
// low-passes what is far off, through the SAME sfx bus as every other sound (no
// second context, so the mute and the ad-audio gates hold). The audio graph is
// faked node by node.
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeNode { kind: string; to: FakeNode[]; connect: (n: FakeNode) => FakeNode; disconnect: () => void; [k: string]: unknown }
const g = vi.hoisted(() => ({ nodes: [] as unknown[], playable: true, ctx: null as unknown, bus: null as unknown }))
const param = (value = 0) => ({ value, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() })
const node = (kind: string, extra: Record<string, unknown> = {}): FakeNode => {
  const n: FakeNode = { kind, to: [], connect(d: FakeNode) { n.to.push(d); return d }, disconnect() {}, ...extra }
  g.nodes.push(n)
  return n
}
const makeCtx = (at: number) => ({
  currentTime: at, state: 'running',
  createStereoPanner: () => node('panner', { pan: param() }),
  createBiquadFilter: () => node('filter', { type: 'lowpass', frequency: param(350), Q: param(1) }),
  createGain: () => node('gain', { gain: param(1) }),
  createOscillator: () => node('osc', { type: 'sine', frequency: param(440), setPeriodicWave: vi.fn(), start: vi.fn(), stop: vi.fn() }),
  createBufferSource: () => node('src', { buffer: null, loop: false, start: vi.fn(), stop: vi.fn() })
})
vi.mock('@/game/audio/engine', () => ({
  audio: () => (g.ctx ? { ctx: g.ctx, sfx: g.bus, music: {} } : null),
  canPlay: () => g.playable, noise: () => ({}), pulse: () => null,
  midiHz: (m: number) => 440 * Math.pow(2, (m - 69) / 12), duckMusic: () => {}
}))
vi.mock('@/use/useAssets', () => ({ registerOneShotSource: vi.fn() }))
vi.mock('@/game/assets/overrides', () => ({ SFX_FILES: new Map() }))

import { installSynth, muffleHz } from '@/game/audio/synth'
import { sfx } from '@/game/audio/sfx'

const of = (kind: string) => (g.nodes as FakeNode[]).filter(n => n.kind === kind)
const pans = () => of('panner').map(n => (n.pan as { value: number }).value)
/** The muffle's low-pass goes straight into the bus (a noise's own colour filter feeds its gain). */
const muffles = () => of('filter').filter(n => n.to.includes(g.bus as FakeNode))
/** The audio clock runs on across cases: the synth's throttle remembers. */
let clock = 0
beforeEach(() => {
  g.ctx = makeCtx(clock += 100)
  g.bus = node('bus')
  g.nodes.length = 0
  g.playable = true
  installSynth()
})

describe('where a sound comes from', () => {
  it('left and right are panned, unfiltered when near', () => {
    sfx('fortHit', 0.8)
    expect(Math.min(...pans())).toBeGreaterThan(0)
    expect(muffles()).toHaveLength(0)
    g.nodes.length = 0
    ;(g.ctx as { currentTime: number }).currentTime += 5
    sfx('fortHit', -0.8)
    expect(Math.max(...pans())).toBeLessThan(0)
  })

  it('muffled: one low-pass into the same bus, lower the further off', () => {
    sfx('cannonFar', 0.2, 1, 0.8)
    expect(muffles()).toHaveLength(1)
    expect((muffles()[0]!.frequency as { value: number }).value).toBeLessThan(4000)
    expect(muffleHz(1)).toBeLessThan(muffleHz(0.5))
    expect(muffleHz(0.5)).toBeLessThan(muffleHz(0))
  })

  it('nothing at all while the sound is held back (mute, an ad)', () => {
    g.playable = false
    sfx('cannon')
    expect([...of('osc'), ...of('src')]).toHaveLength(0)
  })

  it('five bricks at once are one sound: the same name is throttled', () => {
    sfx('brickFall')
    const n = of('src').length
    for (let k = 0; k < 4; k++) sfx('brickFall')
    expect(of('src')).toHaveLength(n)
  })
})
