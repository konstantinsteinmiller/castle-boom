// The Frost Master's ice, the Blaze Master's fire, the Volt Master's lightning and the Gale Master's wind, running outwards: the
// wave you see is the wave that hits.
import { describe, expect, it, vi } from 'vitest'
import { Object3D, type Mesh, type ShaderMaterial, type Vector3 } from 'three'
import { FROST_REACH, FROST_SPEED, FrostWave, frostSpikes } from '@/game/fx/frostWave'
import { FIRE_REACH, FireWave, fireFeet } from '@/game/fx/fireWave'
import { VOLT_REACH, VoltWave, voltFeet } from '@/game/fx/voltWave'
import { WIND_REACH, WindWave, windFeet } from '@/game/fx/wind'
import { MAGNET_REACH, MagnetWave, magnetFeet } from '@/game/fx/magnetWave'
import { BREAKER, BREAKER_TALL, DRY_MAX, SWIRL_R, TIDE_REACH, TideWave } from '@/game/fx/tideWave'
import { BURST_S, SCRAP_REACH, ScrapWave, WHIRL_OUT, scrapFeet } from '@/game/fx/scrapWave'
import { NeonWave } from '@/game/fx/neonWave'
import { DrillWave } from '@/game/fx/drillWave'
import { VexWave } from '@/game/fx/vexWave'
import { ROTOR_REACH, RotorWave } from '@/game/fx/rotorWave'
import { arcGeometry, buildArcs } from '@/game/fx/arcs'
import { elementWave } from '@/game/fx/groundWave'
import { BOSSES } from '@/game/data/bosses'

const DT = 1 / 60

describe('the frost wave', () => {
  it('stands all round him, over the whole reach, with no gap to stand in', () => {
    const s = frostSpikes(1.5)
    expect(Math.min(...s.map(q => q.d))).toBeGreaterThan(1)
    for (let r = 3; r < FROST_REACH - 1; r += 2) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        const near = Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r)))
        expect(near, `${r} m, ${k}`).toBeLessThan(1.8)
      }
    }
  })

  it('runs out at its speed, throws snow only while it runs, then is gone', () => {
    const w = new FrostWave()
    const drawn = (): boolean => w.root.children.some(c => c.visible)
    const emit = vi.fn()
    expect(drawn()).toBe(false)
    w.update(DT, { emit })
    expect(emit).not.toHaveBeenCalled()
    w.cast(5, 6, 12)
    expect(drawn()).toBe(true)
    for (let i = 0; i < 30; i++) w.update(DT, { emit })
    expect(w.front).toBeCloseTo(FROST_SPEED * 0.5, 3)
    const far = emit.mock.calls.at(-1)![0]
    expect(Math.hypot(far.x - 5, far.z - 6)).toBeCloseTo(w.front, 3)
    for (let i = 0; i < 90; i++) w.update(DT, { emit })
    expect(drawn()).toBe(false)
    expect(w.front).toBeLessThan(0)
    // The next cast starts at him again.
    w.cast(0, 0, 12)
    expect(w.front).toBe(0)
  })
})

describe('the fire wave', () => {
  it('stands all round him, over every ring he throws, with no gap to stand in', () => {
    expect(FIRE_REACH).toBeGreaterThan(12)
    expect(FIRE_REACH).toBeGreaterThan(BOSSES.blazeMaster.blast.r)
    const s = fireFeet(5)
    for (let r = 2; r < FIRE_REACH - 1; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        expect(Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r))), `${r} m, ${k}`).toBeLessThan(0.8)
      }
    }
  })

  it('two rings run at once, each at its own speed, and nothing stands past their reach', () => {
    const w = new FireWave()
    const emit = vi.fn()
    w.cast(0, 0, 9, 7)
    for (let i = 0; i < 33; i++) w.update(DT, { emit })
    w.cast(1, 1, 5, 18)
    const live = w.root.children.filter(c => c.visible)
    expect(live).toHaveLength(2)
    w.update(DT, { emit })
    expect(w.front).toBeCloseTo(18 * DT, 5)
    for (let i = 0; i < 120; i++) w.update(DT, { emit })
    expect(w.root.children.filter(c => c.visible)).toHaveLength(0)
  })

  it('ice is the Frost Master\'s, fire the Blaze Master\'s, lightning the Volt Master\'s, wind the Gale Master\'s, the field the Magnet Master\'s, water the Tide Master\'s, scrap the Scrapyard Master\'s, neon the Neon Master\'s, the wash the Rotor Master\'s, broken ground the Drill Master\'s, and nobody else\'s', () => {
    const w = { frost: new FrostWave(), fire: new FireWave(), volt: new VoltWave(), wind: new WindWave(), magnet: new MagnetWave(), tide: new TideWave(), scrap: new ScrapWave(), neon: new NeonWave(), rotor: new RotorWave(), drill: new DrillWave() }
    expect(elementWave(w, { bossId: 'frostMaster' })).toBe(w.frost)
    expect(elementWave(w, { bossId: 'blazeMaster' })).toBe(w.fire)
    expect(elementWave(w, { bossId: 'voltMaster' })).toBe(w.volt)
    expect(elementWave(w, { bossId: 'galeMaster' })).toBe(w.wind)
    expect(elementWave(w, { bossId: 'magnetMaster' })).toBe(w.magnet)
    expect(elementWave(w, { bossId: 'tideMaster' })).toBe(w.tide)
    expect(elementWave(w, { bossId: 'scrapper' })).toBe(w.scrap)
    expect(elementWave(w, { bossId: 'neonMaster' })).toBe(w.neon)
    expect(elementWave(w, { bossId: 'rotorMaster' })).toBe(w.rotor)
    expect(elementWave(w, { bossId: 'drillMaster' })).toBe(w.drill)
    // Dr. Vex has light of his own, and the Volt Master's lightning for his volt ring
    const v = { ...w, vexWave: new VexWave() }
    expect(elementWave(v, { bossId: 'vexMk1', attack: 'roar' })).toBe(v.vexWave)
    expect(elementWave(v, { bossId: 'vexMk1', attack: 'voltRing' })).toBe(v.volt)
    expect(elementWave({}, { bossId: 'frostMaster' })).toBeNull()
  })
})

describe('the wind', () => {
  const drawn = (w: WindWave): number => w.root.children.filter(c => c.visible).length

  it('reaches as far as every ring he throws, with curls of air all over the floor it crosses', () => {
    expect(WIND_REACH).toBeGreaterThan(12)
    expect(WIND_REACH).toBeGreaterThan(BOSSES.galeMaster.blast.r)
    const s = windFeet(0.4)
    for (let r = 2; r < WIND_REACH - 1; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        expect(Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r))), `${r} m, ${k}`).toBeLessThan(1.8)
      }
    }
  })

  it('a tornado stands where it is said to be, one for each, and dies down once it is no more', () => {
    const w = new WindWave()
    const emit = vi.fn()
    const [a, b] = [{}, {}]
    expect(drawn(w)).toBe(0)
    for (let i = 0; i < 30; i++) {
      w.twister(a, i * 0.1, 2, 0.95)
      w.twister(b, -i * 0.1, 3, 0.95)
      w.update(DT, { emit })
    }
    expect(w.twisting).toBe(2)
    expect(w.root.children.filter(c => c.visible).map(c => [+c.position.x.toFixed(3), c.position.z])).toEqual([[2.9, 2], [-2.9, 3]])
    for (let i = 0; i < 30; i++) w.update(DT, { emit })
    expect(w.twisting).toBe(0)
    expect(drawn(w)).toBe(0)
  })

  it('his three blades circle him only while he winds up', () => {
    const w = new WindWave()
    w.orbit(5, 1.2, 6, 2.4, 0.7, 0.1)
    expect(drawn(w)).toBe(1)
    const blades = w.root.children.find(c => c.visible)!.children
    expect(blades).toHaveLength(3)
    for (const b of blades) expect(Math.hypot(b.position.x - 5, b.position.z - 6)).toBeCloseTo(2.4, 5)
    for (let i = 0; i < 10; i++) w.update(DT, { emit: vi.fn() })
    expect(drawn(w)).toBe(0)
  })
})

describe('the magnet\'s field', () => {
  const drawn = (w: MagnetWave): number => w.root.children.filter(c => c.visible).length

  it('reaches as far as every ring he throws, with filings all over the floor it crosses', () => {
    expect(MAGNET_REACH).toBeGreaterThan(12)
    expect(MAGNET_REACH).toBeGreaterThan(BOSSES.magnetMaster.blast.r)
    const s = magnetFeet(0.8)
    for (let r = 2; r < MAGNET_REACH - 1; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        expect(Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r))), `${r} m, ${k}`).toBeLessThan(1.3)
      }
    }
  })

  it('his pull is there while he pulls, turned at Flux, and dies down after', () => {
    const w = new MagnetWave()
    const emit = vi.fn()
    expect(drawn(w)).toBe(0)
    for (let i = 0; i < 30; i++) {
      w.pull(5, 6, 9, 6)
      w.update(DT, { emit })
    }
    expect(w.pulling).toBe(1)
    const f = w.root.children.find(c => c.visible)!
    expect([f.position.x, f.position.z]).toEqual([5, 6])
    expect(f.rotation.y).toBeCloseTo(Math.PI / 2, 5)
    for (let i = 0; i < 30; i++) w.update(DT, { emit })
    expect(w.pulling).toBe(0)
    expect(drawn(w)).toBe(0)
  })

  it('comes up only as far as it is told, and is gone at once when it is stopped', () => {
    const w = new MagnetWave(false)
    const emit = vi.fn()
    for (let i = 0; i < 30; i++) { w.pull(0, 0, 0, 5, 0.4); w.update(DT, { emit }) }
    expect(w.pulling).toBeCloseTo(0.4, 5)
    // Lines alone: this one has no lumps to hold
    w.tether(0, 0, 1, 0, 0, 2, 3)
    w.hold(1, 0, 1, 0, 0, 2, 3, 1, 0)
    expect(w.holding).toBe(1)
    w.cast(0, 0, 6, 8)
    expect(drawn(w)).toBe(3)
    w.halt()
    expect([drawn(w), w.holding, w.pulling]).toEqual([0, 0, 0])
    expect(w.front).toBeLessThan(0)
  })

  it('a lump of scrap hangs where it is said to be, on its lines, until he lets go', () => {
    const w = new MagnetWave()
    const emit = vi.fn()
    w.hold(0, 0, 1, 0, 4, 1.2, 3, 1.25, 0)
    w.hold(1, 0, 1, 0, -4, 1.2, 3, 1.25, 0)
    w.hold(99, 0, 1, 0, 0, 0, 0, 1, 0)
    expect(w.holding).toBe(2)
    expect(drawn(w)).toBe(4)
    for (let i = 0; i < 10; i++) {
      w.hold(1, 0, 1, 0, -4, 1.2, 3, 1.25, i * DT)
      w.update(DT, { emit })
    }
    expect(w.holding).toBe(1)
    for (let i = 0; i < 10; i++) w.update(DT, { emit })
    expect(drawn(w)).toBe(0)
  })
})

describe('the rotor wash', () => {
  const drawn = (w: RotorWave): number => w.root.children.filter(c => c.visible).length
  const emit = vi.fn()

  it('reaches as far as every ring he throws', () => {
    expect(ROTOR_REACH).toBeGreaterThan(12)
    expect(ROTOR_REACH).toBeGreaterThan(BOSSES.rotorMaster.blast.r)
  })

  it('a roll of air runs with its gust, turned the way it runs, and dies down once that is gone', () => {
    const w = new RotorWave()
    const [a, b] = [{}, {}]
    expect(drawn(w)).toBe(0)
    for (let i = 0; i < 30; i++) {
      w.roll(a, i * 0.1, 2, 1, 0, 1.2)
      w.roll(b, 0, -i * 0.1, 0, -1, 1.2)
      w.update(DT, { emit })
    }
    expect(w.rolling).toBe(2)
    const [p, q] = w.root.children.filter(c => c.visible)
    expect([p!.position.x, p!.position.z, p!.rotation.y].map(v => +v.toFixed(3))).toEqual([2.9, 2, 1.571])
    expect(+Math.abs(q!.rotation.y).toFixed(3)).toBe(3.142)
    for (let i = 0; i < 30; i++) w.update(DT, { emit })
    expect(w.rolling).toBe(0)
    expect(drawn(w)).toBe(0)
  })

  it('his rotor blows down on the floor only while it is said to', () => {
    const w = new RotorWave()
    for (let i = 0; i < 20; i++) { w.down(3, 4, 6); w.update(DT, { emit }) }
    expect(w.blowing).toBe(true)
    expect(drawn(w)).toBe(1)
    for (let i = 0; i < 30; i++) w.update(DT, { emit })
    expect(w.blowing).toBe(false)
    expect(drawn(w)).toBe(0)
  })
})

describe('the tide', () => {
  const drawn = (w: TideWave): number => w.root.children.filter(c => c.visible).length
  const emit = vi.fn()

  it('its breaker reaches as far as every ring he throws, and stands where it hits', () => {
    expect(TIDE_REACH).toBeGreaterThan(12)
    expect(TIDE_REACH).toBeGreaterThan(BOSSES.tideMaster.blast.r)
    // A ring hits within 0.6 m of its line: the crest and the foot stand inside that
    const high = BREAKER.filter(b => b[1] > BREAKER_TALL * 0.8)
    expect(high.length).toBeGreaterThan(2)
    for (const [u] of high) expect(Math.abs(u)).toBeLessThan(0.65)
    expect(Math.max(...BREAKER.map(b => b[0]))).toBeLessThan(0.6)
    // No part of it lies in the floor's plane but its two ends
    expect(BREAKER.slice(1, -1).every(b => b[1] > 0)).toBe(true)
  })

  it('a wall of water runs with what it is, turned the way it runs, and falls when that is gone', () => {
    const w = new TideWave()
    const [a, b] = [{}, {}]
    expect(drawn(w)).toBe(0)
    for (let i = 0; i < 30; i++) {
      w.surge(a, 3, i * 0.1, 1, 0, 1.3)
      w.surge(b, -3, 0, 0, 1, 1.3)
      w.update(DT, { emit })
    }
    expect(w.surging).toBe(2)
    const m = w.root.children.find(c => c.visible)!
    expect([m.position.x, m.position.z]).toEqual([3, 29 * 0.1])
    expect(m.rotation.y).toBeCloseTo(Math.PI / 2, 5)
    // More than fit take the oldest, never throw
    for (let k = 0; k < 8; k++) w.surge({}, k, 0, 0, 1, 1)
    for (let i = 0; i < 60; i++) w.update(DT, { emit })
    expect(w.surging).toBe(0)
    expect(drawn(w)).toBe(0)
  })

  it('all of it rides on the water that already stands in his room (the Locks have their own tide)', () => {
    const w = new TideWave()
    w.waterline = 0.6
    w.flood({ x0: 0, z0: 0, w: 21, h: 21 }, 1, [], 2)
    w.update(DT, { emit })
    w.root.updateMatrixWorld(true)
    const sea = w.root.children.find(c => c.visible)!
    expect(sea.matrixWorld.elements[13]).toBeGreaterThan(0.6 + 0.2)
    w.waterline = 0
    w.update(DT, { emit })
    expect(w.root.position.y).toBe(0)
  })

  it('the Puffer Matriarch\'s own: the rings and a small whirlpool, none of his walls or his flood', () => {
    const his = new TideWave()
    const w = new TideWave({ round: 24, pool: 0.45 })
    const tris = (t: TideWave): number => { let n = 0; t.root.traverse((c) => { n += (c as Mesh).geometry?.index?.count ?? 0 }); return n }
    expect(tris(w)).toBeLessThan(tris(his) / 2)
    for (let i = 0; i < 40; i++) { w.swirl(5, 6); w.update(DT, { emit }) }
    const pool = w.root.children.filter(c => c.visible)
    expect(pool.length).toBeGreaterThan(0)
    expect(Math.max(...pool.map(c => c.scale.x))).toBeCloseTo(0.45, 5)
    for (let i = 0; i < 40; i++) w.update(DT, { emit })
    expect(drawn(w)).toBe(0)
  })

  it('the whirlpool turns while he turns it, and is gone after', () => {
    expect(SWIRL_R).toBeGreaterThan(6)
    const w = new TideWave()
    for (let i = 0; i < 40; i++) { w.swirl(5, 6); w.update(DT, { emit }) }
    expect(w.swirling).toBe(1)
    expect(drawn(w)).toBe(2)
    for (let i = 0; i < 40; i++) w.update(DT, { emit })
    expect(drawn(w)).toBe(0)
  })

  it('the flood covers the room but for its dry spots (a broken pillar gives none), and drains', () => {
    const w = new TideWave()
    const dry = [{ x: 4, z: 5 }, { x: 8, z: 9, gone: true }, ...Array.from({ length: DRY_MAX + 3 }, (_, k) => ({ x: k, z: 0 }))]
    for (let i = 0; i < 20; i++) { w.flood({ x0: 0, z0: 3, w: 30, h: 24 }, 1, dry, 2); w.update(DT, { emit }) }
    expect(w.flooding).toBeCloseTo(1, 5)
    const m = w.root.children.find(c => c.visible) as Mesh
    expect([m.position.x, m.position.z, m.scale.x, m.scale.z]).toEqual([15, 15, 30, 24])
    // Clear of the floor, well under Flux's eyes
    expect(m.position.y).toBeGreaterThan(0.1)
    expect(m.position.y).toBeLessThan(0.5)
    const spots = (m.material as ShaderMaterial).uniforms.uDry!.value as Vector3[]
    expect(spots[0]!.toArray()).toEqual([4, 5, 2])
    expect(spots.some(s => s.x === 8 && s.y === 9)).toBe(false)
    for (let i = 0; i < 60; i++) w.update(DT, { emit })
    expect(w.flooding).toBe(0)
    expect(drawn(w)).toBe(0)
  })
})

describe('the scrap', () => {
  const drawn = (w: ScrapWave): number => w.root.children.filter(c => c.visible).length
  const emit = vi.fn()

  it('reaches as far as every ring he throws, with something thrown up wherever it hits', () => {
    // (12: his roar; to its very end)
    expect(SCRAP_REACH).toBeGreaterThan(12)
    expect(SCRAP_REACH).toBeGreaterThan(BOSSES.scrapper.blast.r)
    for (const per of [0.4, 0.85]) {
      const s = scrapFeet(per)
      for (let r = 2; r < SCRAP_REACH - 1; r += 1) {
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2
          expect(Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r))), `${per}, ${r} m, ${k}`).toBeLessThan(1.7)
        }
      }
    }
  })

  it('stays cheap: a wave of it under the triangles of two bosses, its ink included', () => {
    const w = new ScrapWave()
    w.cast(0, 0, 12, 10)
    let n = 0
    w.root.children.find(c => c.visible)!.traverse(o => { const g = (o as Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3 })
    expect(n).toBeGreaterThan(2000)
    expect(n).toBeLessThan(34000)
  })

  it('flies round him while he whirls, inside where it hits, and falls after', () => {
    expect(WHIRL_OUT).toBeLessThanOrEqual(2.4)
    const w = new ScrapWave()
    for (let i = 0; i < 30; i++) { w.whirl(5, 6); w.update(DT, { emit }) }
    expect(w.whirling).toBe(1)
    expect(drawn(w)).toBe(1)
    for (let i = 0; i < 30; i++) w.update(DT, { emit })
    expect(w.whirling).toBe(0)
    expect(drawn(w)).toBe(0)
  })

  it('what breaks lies about for a moment and is gone; more than fit take the oldest', () => {
    const w = new ScrapWave()
    for (let k = 0; k < 11; k++) { w.burst(k, 1, 0, 1); w.update(DT, { emit }) }
    expect(w.bursting).toBe(8)
    for (let i = 0; i < (BURST_S + 0.1) / DT; i++) w.update(DT, { emit })
    expect(w.bursting).toBe(0)
    expect(drawn(w)).toBe(0)
  })
})

describe('the volt wave', () => {
  it('reaches as far as every ring he throws, with arcs all over the floor it crosses', () => {
    expect(VOLT_REACH).toBeGreaterThan(12)
    expect(VOLT_REACH).toBeGreaterThan(BOSSES.voltMaster.blast.r)
    const s = voltFeet(0.5)
    for (let r = 2; r < VOLT_REACH - 1; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        expect(Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r))), `${r} m, ${k}`).toBeLessThan(1.6)
      }
    }
  })

  it('his chain bolt is there at once and gone within a third of a second; more than fit take the oldest', () => {
    const w = new VoltWave()
    const emit = vi.fn()
    expect(w.striking).toBe(0)
    w.strike(0, 1, 0, 4, 1, 4)
    expect(w.striking).toBe(1)
    for (let i = 0; i < 20; i++) w.update(DT, { emit })
    expect(w.striking).toBe(0)
    expect(w.root.children.filter(c => c.visible)).toHaveLength(0)
    for (let i = 0; i < 6; i++) w.strike(0, 1, 0, i, 1, 4)
    expect(w.striking).toBe(3)
    expect(emit).not.toHaveBeenCalled()
  })

  it('his chain bolt stays on the hand it leaves while he moves', () => {
    const w = new VoltWave()
    const hand = new Object3D()
    w.strike(0, 1, 0, 4, 1, 4, hand, 0.27)
    hand.position.set(2, 3, 4)
    hand.updateMatrixWorld()
    const bolt = w.root.children.find(c => c.visible) as Mesh
    ;(bolt.onBeforeRender as () => void)()
    const a = (bolt.material as ShaderMaterial).uniforms.uA!.value
    expect([a.x, a.y, a.z].map(v => +v.toFixed(3))).toEqual([2, 2.73, 4])
  })

  it('an arc drawn as anything else (a hologram) is nothing at all', () => {
    const g = arcGeometry([[[1, 2, 3, 4], [5, 6, 7, 8]]])
    expect([...g.attributes.position!.array].every(v => v === 0)).toBe(true)
    const mesh = buildArcs([{ x: 0, y: 0, z: 0, r: 0.1, dx: 0, dy: -1, dz: 0, len: 0.2, n: 6 }])
    expect(mesh.geometry.index!.count / 3).toBe(60)
    expect(mesh.frustumCulled).toBe(false)
  })
})
