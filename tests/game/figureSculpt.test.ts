// @vitest-environment jsdom
// The sculpted Crimson, Flux, Steel Hound, Icebreaker Brute and Arc Spider (tools/blender), full and light:
// inside their budgets with the outline, on the very bones the game poses, no
// broken vertex, no two surfaces in one plane, the drawn one's size, and on the
// floor in every move that stands on it: no boot or paw in it, none over it.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, Vector3, type SkinnedMesh } from 'three'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { carve } from '@/game/models/carve'
import { buildRival, easeRival, newRivalPose, poseRival, type RivalPose } from '@/game/models/rival'
import { animateHeroHop, animateHeroIdle, animateHeroVictory, animateHeroWalk, buildHero } from '@/game/models/hero'
import { HERO_GAIT, JOG_BOB, JOG_GAIT, newMotion } from '@/game/models/motion'
import { buildSteelHound, newHoundPose, poseSteelHound, type HoundPose } from '@/game/models/miniBoss/steelHound'
import { buildIcebreakerBrute, BRUTE_STRIDE, newBrutePose, poseIcebreakerBrute, type BrutePose } from '@/game/models/miniBoss/icebreakerBrute'
import { ICEBREAKER_BRUTE } from '@/game/sim/miniBoss/icebreakerBrute'
import { ARC_SPIDER } from '@/game/sim/miniBoss/arcSpider'
import { buildArcSpider, newSpiderPose, poseArcSpider, spiderCadence, spiderPace, tripodOf, type SpiderPose } from '@/game/models/miniBoss/arcSpider'
import type { Rig } from '@/game/models/kit'
import { STEEL_HOUND } from '@/game/sim/miniBoss/steelHound'
import { coplanarPairs } from './coplanar'

const read = (file: string) => {
  const f = readFileSync([`src/assets/models/figures/${file}`, `src/assets/models/review/figures/${file}`].find(existsSync)!)
  return parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)
}
const rival = (o: Partial<RivalPose>) => (r: Rig): void => poseRival(r, { ...newRivalPose(), time: 1.3, ...o })
const hound = (o: Partial<HoundPose>) => (r: Rig): void => poseSteelHound(r, { ...newHoundPose(), time: 1.3, ...o })
const brute = (o: Partial<BrutePose>) => (r: Rig): void => poseIcebreakerBrute(r, { ...newBrutePose(), time: 1.3, ...o })
const spider = (o: Partial<SpiderPose>) => (r: Rig): void => poseArcSpider(r, { ...newSpiderPose(), time: 1.3, ...o })
const walk = (g: typeof HERO_GAIT, bob: number, phase: number) => (r: Rig): void => animateHeroWalk(r, Object.assign(newMotion(1), { walk: 1, fwd: 1, side: 0, phase }), 1.3, g, bob)
const steps = [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]

const FIGURES = [
  ['the Crimson', 'crimson.bin', 15000, buildRival, {
    idle: rival({}), 'a held charge': rival({ aim: 1, charge: 1 }), guard: rival({ guard: 1 }), crouch: rival({ crouch: 1 }), dash: rival({ dash: 1 }), triumph: rival({ triumph: 1 }),
    ...Object.fromEntries(steps.map(p => [`run ${p}`, rival({ run: 1, phase: p })]))
  }],
  ['Flux', 'flux.bin', 20000, () => buildHero(), {
    idle: (r: Rig) => animateHeroIdle(r, 1.3), victory: (r: Rig) => animateHeroVictory(r, 1.3), 'before a hop': (r: Rig) => animateHeroHop(r, 1, 0, 1.3),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, walk(HERO_GAIT, 1, p)], [`jog ${p}`, walk(JOG_GAIT, JOG_BOB, p)]]))
  }],
  ['the Steel Hound', 'steelHound.bin', 15000, () => buildSteelHound(), {
    idle: hound({}), crouch: hound({ crouch: 1 }), inhale: hound({ inhale: 1 }), breath: hound({ breath: 1 }), howl: hound({ howl: 1 }), dying: hound({ dying: 1 }), 'braking': hound({ brake: 1 }), reeling: hound({ daze: 1 }), stalking: hound({ run: 0.3, side: 1, phase: 1 }),
    ...Object.fromEntries(steps.map(p => [`run ${p}`, hound({ run: 1, phase: p })]))
  }],
  ['the Icebreaker Brute', 'icebreakerBrute.bin', 20000, () => buildIcebreakerBrute(), {
    idle: brute({}), raise: brute({ raise: 1, heat: 2.4 }), slam: brute({ slam: 1 }), lift: brute({ lift: 1 }), hurl: brute({ lift: 1, hurl: 1 }), shield: brute({ shield: 1 }), dying: brute({ dying: 1 }), 'half a step': brute({ walk: 0.2, phase: 1 }),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, brute({ walk: 1, phase: p })], [`shield walk ${p}`, brute({ walk: 0.5, shield: 1, phase: p })]]))
  }],
  ['the Arc Spider', 'arcSpider.bin', 20000, () => buildArcSpider(), {
    idle: spider({}), rear: spider({ rear: 1, heat: 2.4 }), crouch: spider({ crouch: 1 }), spit: spider({ spit: 1, crouch: 0.4 }), drum: spider({ drum: 1 }), 'half reared': spider({ rear: 0.5 }), dying: spider({ dying: 1 }), 'half dead': spider({ dying: 0.5 }),
    ...Object.fromEntries(steps.flatMap(p => [[`walk ${p}`, spider({ run: 1, phase: p, step: p, vx: 4.2 })], [`dash ${p}`, spider({ run: 1, dash: 1, phase: p, step: p, vz: 13 })], [`turn ${p}`, spider({ step: p, turn: 3 })]]))
  }]
] as const

describe.each(FIGURES.flatMap(([n, f, max, drawn, moves]) => [[n, read(f), max, drawn, moves], [`${n}, light`, read(`lite/${f}`), 9000, drawn, moves]] as const))('%s', (_, d, budget, drawn, moves) => {
  it('stays inside its triangle budget, the outline included', () => {
    expect(d.tris.toon + d.tris.glow + d.tris.hull).toBeLessThanOrEqual(budget)
  })

  it('was made for the bones the game poses, each where it is at rest', () => {
    const was = drawn()
    const now = buildSculptedRig(d)
    expect(now.height).toBeCloseTo(was.height, 1)
    for (const r of [was, now]) r.root.updateMatrixWorld(true)
    const own = d.bones.map(b => b[0])
    for (const name in was.bones) {
      expect(own).toContain(name)
      expect(now.bones[name]!.getWorldPosition(new Vector3()).distanceTo(was.bones[name]!.getWorldPosition(new Vector3())), name).toBeLessThan(1e-3)
    }
    // …and the file's own places are the loader's
    now.root.scale.setScalar(1)
    now.root.updateMatrixWorld(true)
    const side = d.extra.mirror ? -1 : 1
    for (const [name, x, y, z] of d.bones) expect(now.bones[name]!.getWorldPosition(new Vector3()).distanceTo(new Vector3(x * side, y, z)), name).toBeLessThan(1e-3)
  })

  it('has no broken vertex', () => {
    for (const g of [d.body, d.hull]) {
      const { position: p, normal: n, skinIndex: s } = g.attributes as Record<string, BufferAttribute>
      let bad = 0
      for (let i = 0; i < p!.count; i++) if (![p!.getX(i), p!.getY(i), p!.getZ(i)].every(Number.isFinite) || Math.abs(Math.hypot(n!.getX(i), n!.getY(i), n!.getZ(i)) - 1) > 0.05 || s!.getX(i) >= d.bones.length) bad++
      expect(bad).toBe(0)
    }
  })

  it('has no two surfaces fighting for one plane', () => {
    const idx = d.body.index!.array
    let o = 0
    const parts = d.parts.map(([, n]) => {
      const g = new BufferGeometry()
      g.setAttribute('position', d.body.attributes.position!)
      g.setIndex(new BufferAttribute(idx.slice(o, o += n * 3), 1))
      return g
    })
    expect([...new Set(coplanarPairs(parts, 0.002).map(q => `${d.parts[q.a]![0]} / ${d.parts[q.b]![0]}`))]).toEqual([])
  })

  it('stands on the floor in every move that does, neither in it nor over it', () => {
    const r = buildSculptedRig(d)
    const mesh = r.mesh as SkinnedMesh
    const n = mesh.geometry.attributes.position!.count
    const v = new Vector3()
    const off: string[] = []
    for (const [name, pose] of Object.entries(moves)) {
      pose(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      let low = Infinity
      for (let i = 0; i < n; i++) low = Math.min(low, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y)
      // (a run leaves the floor for a moment)
      if (low < -0.035 || low > (/run|jog/.test(name) ? 0.12 : 0.035)) off.push(`${name}: ${low.toFixed(3)}`)
    }
    expect(off).toEqual([])
  })
})

describe('the Crimson flows from pose to pose', () => {
  it('gets to every pose he is given, his mane last, and takes a cut at once', () => {
    const r = buildSculptedRig(read('crimson.bin'))
    rival({})(r)
    easeRival(r, 0)
    const from = { arm: r.bones.shoulderR!.quaternion.clone(), mane: r.bones.tail3!.quaternion.clone() }
    const left: Record<string, number> = {}
    const aim = rival({ aim: 1, dash: 1 })
    aim(r)
    const to = { arm: r.bones.shoulderR!.quaternion.clone(), mane: r.bones.tail3!.quaternion.clone() }
    for (let i = 0; i < 90; i++) {
      aim(r)
      easeRival(r, 1 / 60)
      if (i === 5) for (const [k, b] of [['arm', 'shoulderR'], ['mane', 'tail3']] as const) left[k] = r.bones[b]!.quaternion.angleTo(to[k]) / from[k].angleTo(to[k])
    }
    expect(left.arm).toBeLessThan(left.mane!)
    for (const [k, b] of [['arm', 'shoulderR'], ['mane', 'tail3']] as const) expect(r.bones[b]!.quaternion.angleTo(to[k])).toBeLessThan(0.01)
    rival({})(r)
    easeRival(r, 1)
    expect(r.bones.shoulderR!.quaternion.angleTo(from.arm)).toBeLessThan(0.01)
  })
})

describe.each(['steelHound.bin', 'lite/steelHound.bin'])('the Steel Hound\'s weak spot, %s', (f) => {
  it('lies on the glowing furnace along its back, as it stands and as it runs', () => {
    const r = buildSculptedRig(read(f))
    const mesh = r.mesh as SkinnedMesh
    const { up, fwd, r: ball } = STEEL_HOUND.def.weak
    const v = new Vector3()
    for (const o of [{}, { run: 1, phase: 1 }, { inhale: 1 }, { breath: 1 }]) {
      hound(o)(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      let inside = 0
      for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
        if (Math.hypot(v.x, v.y - up, v.z - fwd) < ball) inside++
      }
      expect(inside, JSON.stringify(o)).toBeGreaterThan(100)
    }
  })
})

describe.each(['icebreakerBrute.bin', 'lite/icebreakerBrute.bin'])('the Icebreaker Brute, %s', (f) => {
  it('throws the very boulder it lifts, and its shield breaks into all of its slabs', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    const count = (g: { attributes: Record<string, { count: number }> }): number => (g.attributes.position?.count ?? 0) / 3
    const of = (re: RegExp): number => d.parts.filter(p => re.test(p[0])).reduce((s, p) => s + p[1], 0)
    const rock = carve(r, 'boulder', [/^(boulder|lump|boulderice)/])!
    expect(count(rock[0]!.toon) + count(rock[0]!.glow)).toBe(of(/^(boulder|lump)/))
    const slabs = carve(r, 'shield', [0, 1, 2, 3, 4].map(k => new RegExp(`^slab${k}$`)).concat(/^(boss|bossriv|flake|grip)$/))!
    expect(slabs.reduce((s, c) => s + count(c.toon) + count(c.glow), 0)).toBe(of(/^(slab|boss|flake|grip)/))
    // (Every one inked, and none lying in the middle of another)
    for (const c of slabs) expect(count(c.hull)).toBeGreaterThan(0)
    for (const a of slabs) for (const b of slabs) if (a !== b) expect(a.at.distanceTo(b.at)).toBeGreaterThan(0.05)
    // One drawn in code has no pieces by name: a stone and shards stand in
    expect(carve(buildIcebreakerBrute(), 'shield', [/slab/])).toBeNull()
  })

  const at = (r: Rig, name: string): Vector3 => r.bones[name]!.getWorldPosition(new Vector3())
  const skin = (r: Rig): Vector3[] => {
    r.root.updateMatrixWorld(true)
    const mesh = r.mesh as SkinnedMesh
    mesh.skeleton.update()
    return Array.from({ length: mesh.geometry.attributes.position!.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  }

  it('wears its weak spot, the frost core, on its back', () => {
    const { up, fwd, r: ball } = ICEBREAKER_BRUTE.def.weak
    const r = buildSculptedRig(read(f))
    for (const o of [{}, { walk: 1, phase: 1 }]) {
      brute(o)(r)
      expect(skin(r).filter(v => Math.hypot(v.x, v.y - up, v.z - fwd) < ball).length, JSON.stringify(o)).toBeGreaterThan(40)
    }
  })

  it('slides neither boot over the floor as it walks', () => {
    const r = buildSculptedRig(read(f))
    // One stand of the left boot: what it goes back is what the body goes on
    const z = [0.4, 1.4, 2.4].map((phase) => {
      brute({ walk: 1, phase })(r)
      r.root.updateMatrixWorld(true)
      return at(r, 'ankleL').z + phase / BRUTE_STRIDE
    })
    for (const q of z) expect(Math.abs(q - z[0]!)).toBeLessThan(0.02)
  })

  it('keeps its fists behind the shield', () => {
    const d = read(f)
    const r = buildSculptedRig(d)
    brute({ shield: 1 })(r)
    const v = skin(r)
    const bone = (i: number): string => d.bones[d.body.attributes.skinIndex!.getX(i)]![0]
    // (in the shield's own frame: the front of its slab is well before them)
    const own = (p: Vector3): Vector3 => r.bones.shield!.worldToLocal(p.clone())
    const fists = v.filter((_, i) => /^elbow/.test(bone(i))).map(p => own(p).z)
    expect(Math.max(...fists)).toBeLessThan(0.05)
  })
})

describe.each(['arcSpider.bin', 'lite/arcSpider.bin'])('the Arc Spider, %s', (f) => {
  const pairs = ([-1, 1] as const).flatMap(s => [0, 1, 2].map(i => [s, i] as const))
  const foot = (r: Rig, s: number, i: number): Vector3 => r.bones[`foot${i}${s < 0 ? 'L' : 'R'}`]!.getWorldPosition(new Vector3())

  it('slides no foot that stands: sideways round the room, forward, turning, at a dash', () => {
    const r = buildSculptedRig(read(f))
    for (const [vx, vz, turn] of [[4.2, 0, 0], [-3, 1, 0], [0, 13, 0], [0, 0, 3], [3, 0, 1.5]] as const) {
      const pace = spiderPace({ vx, vz, turn })
      const rate = pace * spiderCadence(pace)
      for (const [s, i] of pairs) {
        // One stand of this leg, from just after it lands to just before it lifts
        const at = [0.1, 0.5, 0.9].map((u) => {
          const step = Math.PI * (u + 0.5) + tripodOf(i, s) * Math.PI
          const t = (u - 0.5) * Math.PI / rate
          r.root.position.set(0, 0, 0)
          spider({ run: 1, step, vx, vz, turn })(r)
          // Where the body is by then: along its way, in the bearing it has
          const yaw = turn * t
          const c = Math.cos(yaw / 2)
          const n = Math.sin(yaw / 2)
          r.root.position.set((vx * c + vz * n) * t, 0, (vz * c - vx * n) * t)
          r.root.rotation.y = yaw
          r.root.updateMatrixWorld(true)
          return foot(r, s, i)
        })
        for (const q of at) expect(Math.hypot(q.x - at[1]!.x, q.z - at[1]!.z), `${vx} ${vz} ${turn}: ${i} ${s}`).toBeLessThan(0.05)
      }
    }
  })

  it('stands on its last four feet, reared up, the other two pairs in the air', () => {
    const r = buildSculptedRig(read(f))
    spider({ rear: 1 })(r)
    r.root.updateMatrixWorld(true)
    for (const s of [-1, 1]) {
      for (const i of [1, 2]) expect(Math.abs(foot(r, s, i).y)).toBeLessThan(0.05)
      for (const i of [0, 3]) expect(foot(r, s, i).y).toBeGreaterThan(1.2)
    }
  })

  it('wears its weak spot, the lens, at the end of its coil', () => {
    const { up, fwd, r: ball } = ARC_SPIDER.def.weak
    const d = read(f)
    const r = buildSculptedRig(d)
    const mesh = r.mesh as SkinnedMesh
    const lens = d.parts.findIndex(p => /^lens/.test(p[0]))
    const from = d.parts.slice(0, lens).reduce((n, p) => n + p[1] * 3, 0)
    for (const o of [{}, { run: 1, vx: 4, step: 1 }]) {
      spider(o)(r)
      r.root.updateMatrixWorld(true)
      mesh.skeleton.update()
      const v = new Vector3()
      let inside = 0
      const n = d.parts[lens]![1] * 3
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(d.body.index!.getX(from + i), v).applyMatrix4(mesh.matrixWorld)
        if (Math.hypot(v.x, v.y - up, v.z - fwd) < ball) inside++
      }
      expect(inside / n, JSON.stringify(o)).toBeGreaterThan(0.6)
    }
  })
})
